"use client";

import { useState, useCallback, RefObject, useRef } from "react";
import { Output, Mp4OutputFormat, BufferTarget, VideoSample, VideoSampleSource, StreamTarget, AudioBufferSource, AudioBufferSink, Input, BlobSource, VideoSampleSink, ALL_FORMATS } from "mediabunny";
import type { VideoCanvasHandle } from "@/types";
import type { ExportQuality, ExportSettings, ExportProgress } from "@/types";
import { QUALITY_SETTINGS, DEFAULT_EXPORT_FPS } from "@/lib/constants";
import { ensureVideoReady, waitForVideoFrame, downloadBlob } from "@/lib/video.utils";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";
import { blobToUint8Array, canvasToBlobFast, getActiveClipAtTime, resolveClipTrimStart } from "@/lib/ffmpeg.utils";
import type { VideoTrackClip } from "@/types/video-track.types";

export type { ExportQuality, ExportSettings, ExportProgress };

interface CancellationToken {
    cancelled: boolean;
}

function playExportCompleteChime() {
    try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(587.33, now);
        gain1.gain.setValueAtTime(0.12, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc1.connect(gain1);
        gain1.connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.3);

        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(880, now + 0.1);
        gain2.gain.setValueAtTime(0.15, now + 0.1);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc2.connect(gain2);
        gain2.connect(ctx.destination);
        osc2.start(now + 0.1);
        osc2.stop(now + 0.5);
    } catch { }
}

export function useVideoExport(
    videoRef: RefObject<HTMLVideoElement | null>,
    canvasRef: RefObject<VideoCanvasHandle | null>,
) {
    const [exportProgress, setExportProgress] = useState<ExportProgress>({
        status: "idle",
        progress: 0,
        message: "",
    });

    const cancellationRef = useRef<CancellationToken>({ cancelled: false });
    const isExportingRef = useRef(false);

    const resetState = useCallback(() => {
        cancellationRef.current = { cancelled: false };
        isExportingRef.current = false;
        setExportProgress({
            status: "idle",
            progress: 0,
            message: "",
        });
    }, []);

    const exportVideo = useCallback(async (settings: ExportSettings): Promise<void> => {
        if (isExportingRef.current) {
            console.log("Export already in progress");
            return;
        }

        cancellationRef.current = { cancelled: false };
        isExportingRef.current = true;

        let wakeLockSentinel: any = null;
        if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
            try {
                wakeLockSentinel = await (navigator as any).wakeLock.request("screen");
            } catch { }
        }

        const video = videoRef.current;
        const canvasHandle = canvasRef.current;

        if (!video || !canvasHandle) {
            setExportProgress({
                status: "error",
                progress: 0,
                message: "No video available to export",
            });
            isExportingRef.current = false;
            return;
        }

        if (!video.duration || video.duration === Infinity || isNaN(video.duration)) {
            setExportProgress({
                status: "error",
                progress: 0,
                message: "Video is not loaded correctly",
            });
            isExportingRef.current = false;
            return;
        }

        const exportCanvas = canvasHandle.getExportCanvas();
        if (!exportCanvas) {
            setExportProgress({
                status: "error",
                progress: 0,
                message: "Failed to get the export canvas",
            });
            isExportingRef.current = false;
            return;
        }

        const qualitySettings = QUALITY_SETTINGS[settings.quality];
        const fps = settings.fps || qualitySettings.fps || DEFAULT_EXPORT_FPS;

        const originalTime = video.currentTime;
        const wasPlaying = !video.paused;
        const originalMuted = video.muted;
        const originalSrc = video.src;

        try {
            setExportProgress({
                status: "preparing",
                progress: 2,
                message: "Preparing video...",
            });

            await ensureVideoReady(video);

            if (cancellationRef.current.cancelled) {
                throw new Error("Export cancelled");
            }

            setExportProgress({
                status: "preparing",
                progress: 5,
                message: "Configuring export...",
            });

            const originalWidth = exportCanvas.width;
            const originalHeight = exportCanvas.height;
            const originalAspectRatio = originalWidth / originalHeight;
            const qualityAspectRatio = qualitySettings.width / qualitySettings.height;

            let targetWidth: number;
            let targetHeight: number;

            if (Math.abs(originalAspectRatio - qualityAspectRatio) < 0.01) {
                targetWidth = qualitySettings.width;
                targetHeight = qualitySettings.height;
            } else if (originalAspectRatio > qualityAspectRatio) {
                targetWidth = qualitySettings.width;
                targetHeight = Math.round(qualitySettings.width / originalAspectRatio);
            } else {
                targetHeight = qualitySettings.height;
                targetWidth = Math.round(qualitySettings.height * originalAspectRatio);
            }

            targetWidth = Math.round(targetWidth / 2) * 2;
            targetHeight = Math.round(targetHeight / 2) * 2;

            exportCanvas.width = targetWidth;
            exportCanvas.height = targetHeight;

            video.muted = true;

            const trimStart = settings.trim?.start ?? 0;
            const trimEnd = settings.trim?.end ?? video.duration;
            const exportDuration = trimEnd - trimStart;
            const speed = settings.speed && settings.speed > 0 ? settings.speed : 1;

            try {
                if (settings.quality === "gif") {
                    if (settings.videoClips && settings.videoClips.length > 1) {
                        throw new Error("La exportación a GIF con varios clips en el timeline aún no está soportada. Exporta como MP4 o une los clips primero.");
                    }
                    await exportWithFFmpegGif(
                        video, canvasHandle, exportCanvas, exportDuration, trimStart, fps,
                        targetWidth, targetHeight, setExportProgress, cancellationRef.current, speed,
                        settings.videoClips
                    );
                } else if (settings.quality === "webm-alpha" || settings.transparentBackground) {
                    if (settings.videoClips && settings.videoClips.length > 1) {
                        throw new Error("La exportación a WebM transparente con varios clips en el timeline aún no está soportada. Exporta como MP4 o une los clips primero.");
                    }
                    await exportWithFFmpegWebM(
                        video, canvasHandle, exportCanvas, exportDuration, trimStart, fps,
                        targetWidth, targetHeight, setExportProgress, cancellationRef.current, speed, settings
                    );
                } else {
                    const effectiveBitrate = settings.bitrate || qualitySettings.bitrate;
                    await exportWithMediabunnyAndAudio(
                        video,
                        canvasHandle,
                        exportCanvas,
                        exportDuration,
                        trimStart,
                        fps,
                        effectiveBitrate,
                        qualitySettings.width,
                        qualitySettings.height,
                        setExportProgress,
                        cancellationRef.current,
                        settings
                    );
                }
            } finally {
                exportCanvas.width = originalWidth;
                exportCanvas.height = originalHeight;

                if (video.src !== originalSrc) {
                    await new Promise<void>((resolve) => {
                        const onLoaded = () => {
                            video.removeEventListener("loadedmetadata", onLoaded);
                            resolve();
                        };
                        video.addEventListener("loadedmetadata", onLoaded, { once: true });
                        video.src = originalSrc;
                        setTimeout(resolve, 2000);
                    });
                }

                video.currentTime = originalTime;
                video.muted = originalMuted;

                if (wasPlaying) {
                    await video.play().catch(() => { });
                }
            }

        } catch (error) {
            if (cancellationRef.current.cancelled) {
                setExportProgress({
                    status: "idle",
                    progress: 0,
                    message: "",
                });
            } else {
                console.error("Error during export:", error);
                setExportProgress({
                    status: "error",
                    progress: 0,
                    message: error instanceof Error ? error.message : "Error during export",
                });
            }
        } finally {
            if (wakeLockSentinel) {
                await wakeLockSentinel.release().catch(() => { });
            }
            isExportingRef.current = false;
        }
    }, [videoRef, canvasRef]);

    const cancelExport = useCallback(() => {
        cancellationRef.current.cancelled = true;
        isExportingRef.current = false;
        setExportProgress({
            status: "idle",
            progress: 0,
            message: "",
        });
    }, []);

    return {
        exportVideo,
        cancelExport,
        resetState,
        exportProgress,
    };
}

/**
 * Decodes the first audio track of a media blob into an AudioBuffer.
 *
 * `AudioContext.decodeAudioData()` only understands a container the browser can demux, and it
 * refuses many of the blobs we hold (WebM with Opus/Vorbis inside an OPFS-stored recording, or
 * fragmented MP4) with "EncodingError: Unable to decode audio data" — which silently produced a
 * muted export. mediabunny already demuxes every container we can export from, so use it as a
 * fallback: it decodes the track packet by packet and hands back AudioBuffers we can slice.
 */
async function decodeBlobAudioToBuffer(blob: Blob, audioCtx: AudioContext): Promise<AudioBuffer | null> {
    // Fast path: let the browser do the whole job when it can.
    try {
        const arrayBuffer = await blob.arrayBuffer();
        return await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    } catch {
        // Fall through to the mediabunny path.
    }

    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
        const audioTrack = await input.getPrimaryAudioTrack();
        if (!audioTrack) return null;

        const trackDuration = await audioTrack.computeDuration();
        const sampleRate = audioTrack.sampleRate;
        const channels = audioTrack.numberOfChannels;
        const totalFrames = Math.ceil(trackDuration * sampleRate);
        if (!Number.isFinite(totalFrames) || totalFrames <= 0) return null;

        const sink = new AudioBufferSink(audioTrack);
        const mixed = audioCtx.createBuffer(channels, totalFrames, sampleRate);

        // `buffers()` yields the whole track in order, which keeps one decoder alive for the
        // entire file instead of one per sample.
        let written = 0;
        for await (const wrapped of sink.buffers(0, trackDuration)) {
            const buffer = wrapped.buffer;
            if (!buffer) continue;
            const offset = Math.round(wrapped.timestamp * sampleRate);
            if (offset >= totalFrames) break;
            const count = Math.min(buffer.length, totalFrames - offset);
            for (let ch = 0; ch < channels; ch++) {
                const source = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
                mixed.copyToChannel(source.subarray(0, count), ch, offset);
            }
            written = Math.max(written, offset + count);
        }
        if (written === 0) return null;
        return mixed;
    } catch (e) {
        console.warn("mediabunny could not decode clip audio either:", e);
        return null;
    } finally {
        await input.dispose?.();
    }
}

async function mixAudioTracksToBuffer(
    duration: number,
    trimStart: number,
    speed: number,
    settings: ExportSettings,
    clips: VideoTrackClip[],
    clipBlobs?: Map<string, Blob>,
    clipAudioStates?: Record<string, boolean>,
): Promise<AudioBuffer | null> {
    try {
        const AudioCtxClass = window.AudioContext
            || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtxClass) return null;
        const decodeCtx = new AudioCtxClass();
        const sampleRate = 44100;
        const outputDuration = duration / speed;
        const totalSamples = Math.ceil(outputDuration * sampleRate);
        if (totalSamples <= 0) return null;

        const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);
        let hasAnyAudio = false;

        const masterVolume = settings.masterVolume ?? 1;
        const hasMultipleClips = clips && clips.length > 1 && clipBlobs;
        const hasOriginalAudio = !settings.muteOriginalAudio && settings.videoHasAudioTrack !== false;

        // 1. Process Video Clip / Source Audio
        if (hasOriginalAudio) {
            if (hasMultipleClips && clipBlobs) {
                for (const clip of clips) {
                    if (clipAudioStates && clipAudioStates[clip.libraryVideoId] === false) continue;
                    const blob = clipBlobs.get(clip.libraryVideoId);
                    if (!blob) continue;
                    try {
                        const audioBuffer = await decodeBlobAudioToBuffer(blob, decodeCtx);
                        if (!audioBuffer) {
                            console.warn("No decodable audio track in clip", clip.libraryVideoId);
                            continue;
                        }
                        const sourceNode = offlineCtx.createBufferSource();
                        sourceNode.buffer = audioBuffer;
                        sourceNode.playbackRate.value = speed;

                        const gainNode = offlineCtx.createGain();
                        gainNode.gain.value = masterVolume;

                        sourceNode.connect(gainNode);
                        gainNode.connect(offlineCtx.destination);

                        const clipStartTimeline = (clip.startTime / speed);
                        const clipTrimStart = clip.trimStart || 0;
                        const clipDuration = (clip.trimEnd - clip.trimStart) / speed;

                        sourceNode.start(clipStartTimeline, clipTrimStart, clipDuration * speed);
                        hasAnyAudio = true;
                    } catch (e) {
                        console.warn("Could not decode clip audio:", e);
                    }
                }
            } else if (settings.videoBlob && settings.videoBlob.size > 0) {
                try {
                    const audioBuffer = await decodeBlobAudioToBuffer(settings.videoBlob, decodeCtx);
                    if (!audioBuffer) {
                        console.warn("No decodable audio track in the source video.");
                    } else {
                        const sourceNode = offlineCtx.createBufferSource();
                        sourceNode.buffer = audioBuffer;
                        sourceNode.playbackRate.value = speed;

                        const gainNode = offlineCtx.createGain();
                        gainNode.gain.value = masterVolume;

                        sourceNode.connect(gainNode);
                        gainNode.connect(offlineCtx.destination);

                        const sourceTrimStart = trimStart || 0;
                        sourceNode.start(0, sourceTrimStart, duration);
                        hasAnyAudio = true;
                    }
                } catch (e) {
                    console.warn("Could not decode source video audio:", e);
                }
            }
        }

        // 2. Extra Timeline Audio Tracks
        if (settings.audioTracks && settings.audioTracks.length > 0) {
            for (const track of settings.audioTracks) {
                if (!track.audioUrl) continue;
                try {
                    const response = await fetch(track.audioUrl);
                    const arrayBuffer = await response.arrayBuffer();
                    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer);
                    const sourceNode = offlineCtx.createBufferSource();
                    sourceNode.buffer = audioBuffer;
                    sourceNode.playbackRate.value = speed;

                    const gainNode = offlineCtx.createGain();
                    gainNode.gain.value = (track.volume ?? 1) * masterVolume;

                    sourceNode.connect(gainNode);
                    gainNode.connect(offlineCtx.destination);

                    const trackStartTimeline = (track.startTime / speed);
                    const trackTrimStart = track.trimStart ?? 0;
                    const trackDuration = track.duration;

                    sourceNode.start(trackStartTimeline, trackTrimStart, trackDuration);
                    hasAnyAudio = true;
                } catch (e) {
                    console.warn("Could not decode audio track:", e);
                }
            }
        }

        await decodeCtx.close().catch(() => {});

        if (!hasAnyAudio) return null;

        const renderedBuffer = await offlineCtx.startRendering();
        return renderedBuffer;
    } catch (e) {
        console.warn("Audio mixing with Web Audio API failed:", e);
        return null;
    }
}

async function exportWithMediabunnyAndAudio(
    video: HTMLVideoElement,
    canvasHandle: VideoCanvasHandle,
    canvas: HTMLCanvasElement,
    duration: number,
    trimStart: number,
    fps: number,
    bitrate: number,
    width: number,
    height: number,
    setProgress: (p: ExportProgress) => void,
    cancellation: CancellationToken,
    settings: ExportSettings
): Promise<void> {
    if (cancellation.cancelled) throw new Error("Export cancelled");

    const speed = settings.speed && settings.speed > 0 ? settings.speed : 1;
    const outputDuration = duration / speed;
    const totalFrames = Math.ceil(outputDuration * fps);
    const frameDuration = 1 / fps;
    const clips = settings.videoClips || [];
    const clipBlobs = settings.videoClipBlobs;
    const hasMultipleClips = clips.length > 1 && !!clipBlobs;
    const sourceTrimStart = resolveClipTrimStart(clips, trimStart);

    setProgress({
        status: "encoding",
        progress: 2,
        message: "Initializing GPU hardware pipelines...",
    });

    // 1. Audio mixing directly in Web Audio (rendered in <50ms)
    let mixedAudioBuffer: AudioBuffer | null = null;
    try {
        mixedAudioBuffer = await mixAudioTracksToBuffer(
            duration,
            trimStart,
            speed,
            settings,
            clips,
            clipBlobs,
            settings.clipAudioStates
        );
    } catch (e) {
        console.warn("Audio mixing error:", e);
    }

    if (cancellation.cancelled) throw new Error("Export cancelled");

    // 2. Hardware Video Demuxer & Decoder Sinks (WebCodecs GPU zero-copy)
    let sourceBlob = settings.videoBlob;
    if (!sourceBlob && video.src && !hasMultipleClips) {
        try {
            const res = await fetch(video.src);
            sourceBlob = await res.blob();
        } catch (e) {
            console.warn("Could not fetch blob from video.src:", e);
        }
    }

    const sinks = new Map<string, { sink: VideoSampleSink; input: Input }>();
    if (!hasMultipleClips && sourceBlob && sourceBlob.size > 0) {
        try {
            const input = new Input({ source: new BlobSource(sourceBlob), formats: ALL_FORMATS });
            const tracks = await input.getVideoTracks();
            if (tracks.length > 0 && (await tracks[0].canDecode())) {
                const sink = new VideoSampleSink(tracks[0]);
                sinks.set("source", { sink, input });
            }
        } catch (e) {
            console.warn("WebCodecs VideoSampleSink initialization failed, falling back to video element:", e);
        }
    } else if (hasMultipleClips && clipBlobs) {
        for (const [id, blob] of clipBlobs.entries()) {
            try {
                const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
                const tracks = await input.getVideoTracks();
                if (tracks.length > 0 && (await tracks[0].canDecode())) {
                    const sink = new VideoSampleSink(tracks[0]);
                    sinks.set(id, { sink, input });
                }
            } catch (e) {
                console.warn(`WebCodecs sink init failed for clip ${id}:`, e);
            }
        }
    }

    // 3. Choose Target (Direct to disk or RAM buffer)
    let target: StreamTarget | BufferTarget;
    let isDirectToDisk = false;
    // Kept so an aborted/errored direct-to-disk export can close (and discard) the half-written file.
    let writableStream: FileSystemWritableFileStream | null = null;
    try {
        const fileHandle = await window.showSaveFilePicker({
            suggestedName: `kamalvid-${width}x${height}.mp4`,
            types: [{ description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }],
        });
        const writable = await fileHandle.createWritable();
        writableStream = writable;
        target = new StreamTarget(writable);
        isDirectToDisk = true;
    } catch {
        // Picker dismissed or File System Access unsupported: fall back to in-memory export.
        target = new BufferTarget();
    }

    // The active pass is tracked here so a cancellation or a failed hardware attempt can force its
    // VideoEncoder closed before we start another one, even though `runEncodingPass` never returns.
    let activeOutput: Output | null = null;

    const runEncodingPass = async (
        acceleration: "prefer-hardware" | "prefer-software",
        passTarget: StreamTarget | BufferTarget,
    ): Promise<Output> => {
        // `fastStart: "in-memory"` used to be forced for every target, which meant a direct-to-disk
        // export still buffered the *entire* muxed movie in RAM before writing a single byte: a long
        // 1080p export holds multiple GB of encoded chunks and the tab freezes around 100%. Only the
        // BufferTarget path can benefit from it without extra cost (the samples already live in RAM
        // there). For a StreamTarget we stream "fragmented" MP4 instead: bytes hit the disk as they
        // are produced, memory stays flat, and the moov box at the head of the file keeps it playable
        // progressively. Trade-off: fragmented MP4 (moof) is slightly less universally accepted by
        // legacy editors, though every modern player and browser handles it.
        const fastStartMode = passTarget instanceof BufferTarget ? "in-memory" : "fragmented";
        const passOutput = new Output({
            format: new Mp4OutputFormat({ fastStart: fastStartMode }),
            target: passTarget,
        });
        activeOutput = passOutput;

        // IMPORTANT: we never feed the live export canvas directly to the encoder.
        // `CanvasSource.add()` builds a VideoSample straight from the canvas and hands it to
        // VideoEncoder.encode(), which is ASYNC. If we kept drawing into the same canvas, the
        // encoder would see a canvas that has already been overwritten by the next frame while
        // our next synchronous draw is in flight. Using a small ring of scratch canvases means
        // the encoder always receives a finished, immutable frame.
        const scratchCanvases: HTMLCanvasElement[] = Array.from({ length: 4 }, () => {
            const c = document.createElement("canvas");
            c.width = canvas.width;
            c.height = canvas.height;
            return c;
        });
        let scratchIndex = 0;

        const videoSource = new VideoSampleSource({
            codec: "avc",
            bitrate: bitrate,
            bitrateMode: "variable",
            latencyMode: "quality",
            keyFrameInterval: fps * 2,
            // H.264 profile/level ladder. Pinning `avc1.640033` (High @ 5.1) globally is what made
            // hardware encoding fail: many GPU encoders only advertise Main (4d40xx) or High up to
            // 4.2, so the level-5.1 request fell back to nothing at all. High @ 4.2 (`64002a`) covers
            // 1080p, and when that is refused we let mediabunny derive the string from the real
            // resolution and bitrate instead of forcing a level.
            fullCodecString:
                acceleration === "prefer-hardware"
                    ? ((width > 1920 || height > 1080) ? "avc1.640033" : "avc1.64002a")
                    : undefined,
            hardwareAcceleration: acceleration,
        });
        passOutput.addVideoTrack(videoSource, { frameRate: fps });

        if (mixedAudioBuffer) {
            const audioSource = new AudioBufferSource({
                codec: "aac",
                bitrate: 192000,
            });
            passOutput.addAudioTrack(audioSource);
            await passOutput.start();
            await audioSource.add(mixedAudioBuffer);
        } else {
            await passOutput.start();
        }

        video.pause();
        let currentClipId: string | null = null;
        let currentClipBlobUrl: string | null = null;
        // Assigned inside the `try` once the per-clip decoders exist, consumed by `finally`.
        let disposeClipCursors: (() => Promise<void>) | null = null;

        const loadClipBlob = async (blob: Blob): Promise<void> => {
            if (currentClipBlobUrl) URL.revokeObjectURL(currentClipBlobUrl);
            const blobUrl = URL.createObjectURL(blob);
            currentClipBlobUrl = blobUrl;
            video.pause();
            video.src = blobUrl;
            await new Promise<void>((resolve, reject) => {
                video.onloadedmetadata = () => resolve();
                video.onerror = () => reject(new Error("Failed to load video"));
            });
        };

        try {
            if (sinks.size === 0) {
                if (hasMultipleClips && clips.length > 0) {
                    const sortedClips = [...clips].sort((a, b) => a.startTime - b.startTime);
                    const firstClip = sortedClips[0];
                    if (firstClip && clipBlobs) {
                        const blob = clipBlobs.get(firstClip.libraryVideoId);
                        if (blob) {
                            await loadClipBlob(blob);
                            currentClipId = firstClip.id;
                        }
                    }
                    video.currentTime = clips[0]?.trimStart || 0;
                } else {
                    video.currentTime = sourceTrimStart;
                }
                await waitForVideoFrame(video);
            }

            const lockedWidth = canvas.width;
            const lockedHeight = canvas.height;

            // Stream generator for single source video with double-buffered GPU prefetching
            const sourceSinkObj = sinks.get("source");
            let singleSampleStream: AsyncGenerator<VideoSample | null, void, unknown> | null = null;
            let nextSamplePromise: Promise<IteratorResult<VideoSample | null, void>> | null = null;

            if (sourceSinkObj && !hasMultipleClips) {
                const timestamps = Array.from({ length: totalFrames }, (_, i) => {
                    const offset = Math.min((i / fps) * speed, duration - 0.001);
                    return sourceTrimStart + offset;
                });
                singleSampleStream = sourceSinkObj.sink.samplesAtTimestamps(timestamps);
                nextSamplePromise = singleSampleStream.next();
            }

            // ── Multi-clip fast path ────────────────────────────────────────────────
            // Calling `sink.getSample(t)` per frame instantiates a fresh VideoSampleSink
            // iterator, hence a fresh VideoDecoder: configure() + seek to the previous
            // keyframe + decode the whole GOP + flush(), for a single frame. Measured at
            // ~900ms/frame. Instead, precompute every frame timestamp on the timeline and
            // let one continuous iterator per clip decode the GOPs sequentially.
            type ClipCursor = {
                stream: AsyncGenerator<VideoSample | null, void, unknown>;
                /** How many *unique* query timestamps were sent to the stream, per index. */
                repeats: number[];
                repeatIndex: number;
                /** Currently decoded sample, shared by every output frame it answers. */
                current: VideoSample | null;
                repeatsLeft: number;
                /** Latest in-flight `stream.next()`, awaited lazily by the frame loop. */
                pending: Promise<IteratorResult<VideoSample | null, void>> | null;
                exhausted: boolean;
            };
            const clipCursors = new Map<string, ClipCursor>();
            if (hasMultipleClips && clipBlobs && sinks.size > 0) {
                // Group timeline frames per clip, keeping monotonic timestamps inside each group
                const framesByClip = new Map<string, number[]>();
                for (let i = 0; i < totalFrames; i++) {
                    const contentOffset = Math.min((i / fps) * speed, duration - 0.001);
                    const active = getActiveClipAtTime(clips, trimStart + contentOffset);
                    if (!active) continue;
                    const list = framesByClip.get(active.clip.libraryVideoId);
                    if (list) list.push(active.clipTime);
                    else framesByClip.set(active.clip.libraryVideoId, [active.clipTime]);
                }
                for (const [libraryVideoId, timestamps] of framesByClip) {
                    const clipSinkObj = sinks.get(libraryVideoId);
                    if (!clipSinkObj || timestamps.length === 0) continue;
                    // Respect the decoder contract: query timestamps must never decrease
                    timestamps.sort((a, b) => a - b);
                    // Small blocks stretched onto a long timeline repeat the same source timestamp many
                    // times. `samplesAtTimestamps` keeps one held sample and *clones* it once per duplicate
                    // timestamp, which can cost hundreds of MB on a 1080p clip. Dedupe here and remember how
                    // many output frames each unique timestamp answers instead.
                    const uniqueTimestamps: number[] = [];
                    const repeatCounts: number[] = [];
                    for (const ts of timestamps) {
                        const lastIndex = uniqueTimestamps.length - 1;
                        if (lastIndex >= 0 && Math.abs(uniqueTimestamps[lastIndex] - ts) <= 1e-6) {
                            repeatCounts[lastIndex]++;
                        } else {
                            uniqueTimestamps.push(ts);
                            repeatCounts.push(1);
                        }
                    }
                    const stream = clipSinkObj.sink.samplesAtTimestamps(uniqueTimestamps);
                    const cursor: ClipCursor = {
                        stream,
                        repeats: repeatCounts,
                        repeatIndex: 0,
                        current: null,
                        repeatsLeft: 0,
                        pending: null,
                        exhausted: false,
                    };
                    clipCursors.set(libraryVideoId, cursor);
                    // Prime the first sample right away so frame 0 doesn't pay the decoder setup.
                    // The `.then` is what guarantees the promise is never left dangling: even if the
                    // cursor is disposed before the loop ever awaits it, the resolved VideoSample is
                    // closed instead of being leaked to the GC.
                    cursor.pending = cursor.stream.next();
                }
            }

            /** Fetches the next sample of a cursor, prefetching the one after it in the background. */
            const advanceCursor = (cursor: ClipCursor): void => {
                if (cursor.exhausted) return;
                cursor.pending = cursor.stream.next();
            };

            /**
             * Pulls the next pre-decoded sample for a clip. The sample stays alive while the same source
             * timestamp answers subsequent output frames (slow motion / stretched clips) and is closed as
             * soon as the next unique timestamp is requested — or when the cursor is disposed.
             */
            const pullClipSample = async (libraryVideoId: string): Promise<VideoSample | null> => {
                const cursor = clipCursors.get(libraryVideoId);
                if (!cursor) return null;
                if (cursor.current && cursor.repeatsLeft > 0) {
                    cursor.repeatsLeft--;
                    return cursor.current;
                }
                // Drop the previous sample now that no more output frames need it.
                cursor.current?.close();
                cursor.current = null;
                if (cursor.exhausted) return null;
                // Await the in-flight prefetch; the next `next()` is kicked off in the background so the
                // decoder can work during our render + encode of the current frame.
                const pending = cursor.pending ?? cursor.stream.next();
                cursor.pending = null;
                const item = await pending;
                if (item.done) {
                    cursor.exhausted = true;
                    return null;
                }
                advanceCursor(cursor);
                if (!item.value) return null;
                cursor.current = item.value;
                cursor.repeatsLeft = (cursor.repeats[cursor.repeatIndex++] ?? 1) - 1;
                return cursor.current;
            };

            /** Releases every decoder once the loop is over (or on cancel). */
            const closeClipCursors = async () => {
                // Collect first: awaiting while mutating the map would be fragile on cancel.
                const cursors = [...clipCursors.values()];
                clipCursors.clear();
                for (const cursor of cursors) {
                    // If a prefetch is still in flight, its result arrives after us; close it on arrival
                    // so it isn't left to the finalization registry.
                    if (cursor.pending) {
                        cursor.pending
                            .then((item) => {
                                if (!item.done && item.value) item.value.close();
                            })
                            .catch(() => { });
                        cursor.pending = null;
                    }
                    cursor.exhausted = true;
                    cursor.current?.close();
                    cursor.current = null;
                    await cursor.stream.return?.(undefined).catch(() => { });
                }
            };
            disposeClipCursors = closeClipCursors;

            const startTime = performance.now();
            let lastProgressTime = 0;
            let smoothedFps = fps;

            for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
                if (cancellation.cancelled) {
                    // Do NOT call `passOutput.cancel()` here: mediabunny closes the target on cancel,
                    // which for a FileSystemWritableFileStream *commits* the half-written MP4. The
                    // caller aborts the writable first, then cancels the encoder.
                    throw new Error("Export cancelled");
                }

                const outputTime = frameIndex / fps;
                const contentOffset = Math.min(outputTime * speed, duration - 0.001);
                const timelineTime = trimStart + contentOffset;

                let sample: VideoSample | null = null;
                let frameOverride: VideoFrame | undefined = undefined;
                // Cursor-owned samples are reused across several output frames, so the loop must
                // not close them; only the streaming paths hand us a sample we own.
                let ownsSample = true;

                if (nextSamplePromise) {
                    const nextItem = await nextSamplePromise;
                    sample = nextItem.done ? null : nextItem.value;
                    if (sample) {
                        frameOverride = sample.toVideoFrame();
                    }
                    if (singleSampleStream && frameIndex + 1 < totalFrames) {
                        nextSamplePromise = singleSampleStream.next();
                    } else {
                        nextSamplePromise = null;
                    }
                } else if (hasMultipleClips && clipBlobs) {
                    const activeClipInfo = getActiveClipAtTime(clips, timelineTime);
                    if (activeClipInfo) {
                        const { clip, clipTime } = activeClipInfo;
                        if (clipCursors.has(clip.libraryVideoId)) {
                            // Fast path: pre-decoded continuous stream
                            sample = await pullClipSample(clip.libraryVideoId);
                            ownsSample = false;
                            if (sample) {
                                frameOverride = sample.toVideoFrame();
                            }
                        } else {
                            const clipSinkObj = sinks.get(clip.libraryVideoId);
                            if (clipSinkObj) {
                                sample = await clipSinkObj.sink.getSample(clipTime);
                                if (sample) {
                                    frameOverride = sample.toVideoFrame();
                                }
                            } else {
                                if (clip.id !== currentClipId) {
                                    const newBlob = clipBlobs.get(clip.libraryVideoId);
                                    if (newBlob) {
                                        await loadClipBlob(newBlob);
                                        currentClipId = clip.id;
                                    }
                                }
                                video.currentTime = clipTime;
                                await waitForVideoFrame(video);
                            }
                        }
                    }
                } else {
                    video.currentTime = sourceTrimStart + contentOffset;
                    await waitForVideoFrame(video);
                }

                if (canvas.width !== lockedWidth || canvas.height !== lockedHeight) {
                    canvas.width = lockedWidth;
                    canvas.height = lockedHeight;
                }

                await canvasHandle.drawFrame(true, timelineTime, frameOverride);

                if (frameOverride) {
                    frameOverride.close();
                }
                if (sample && ownsSample) {
                    sample.close();
                }

                // Copy the finished frame into a scratch canvas so the encoder can consume it
                // asynchronously while we immediately render the next frame.
                const scratch = scratchCanvases[scratchIndex];
                scratchIndex = (scratchIndex + 1) % scratchCanvases.length;
                const scratchCtx = scratch.getContext("2d");
                if (!scratchCtx) throw new Error("Failed to get 2D context for the export buffer");
                scratchCtx.drawImage(canvas, 0, 0);

                const videoFrame = new VideoFrame(scratch, {
                    timestamp: Math.round(outputTime * 1_000_000),
                    duration: Math.round(frameDuration * 1_000_000),
                });

                try {
                    const frameSample = new VideoSample(videoFrame);
                    try {
                        await videoSource.add(frameSample);
                    } finally {
                        frameSample.close();
                    }
                } finally {
                    videoFrame.close();
                }

                const now = performance.now();
                const elapsedSec = (now - startTime) / 1000;
                const framesDone = frameIndex + 1;
                const instantFps = elapsedSec > 0 ? framesDone / elapsedSec : fps;
                smoothedFps = smoothedFps * 0.85 + instantFps * 0.15;
                const speedMultiplier = Number((smoothedFps / fps).toFixed(1));
                const remainingFrames = totalFrames - framesDone;
                const etaSeconds = Math.max(0, Math.ceil(remainingFrames / Math.max(1, smoothedFps)));

                if (now - lastProgressTime > 120 || frameIndex === totalFrames - 1) {
                    lastProgressTime = now;
                    const progress = 5 + Math.round((frameIndex / totalFrames) * 90);
                    setProgress({
                        status: "encoding",
                        progress,
                        message: `Encoding frame ${framesDone}/${totalFrames} (${fps}fps)...`,
                        fpsCurrent: Math.round(smoothedFps),
                        speedMultiplier,
                        etaSeconds,
                        currentFrame: framesDone,
                        totalFrames,
                    });
                }
            }
        } finally {
            await disposeClipCursors?.();
            if (currentClipBlobUrl) {
                URL.revokeObjectURL(currentClipBlobUrl);
                currentClipBlobUrl = null;
            }
        }

        return passOutput;
    };

    let output: Output;
    let usedDirectToDisk = isDirectToDisk;
    // WebCodecs surfaces some failures as an out-of-band "EncodingError" thrown from the
    // encoder error callback, which kills *every* subsequent frame even after we recreate the
    // encoder. Treat that as non-recoverable and jump straight to the software pass.
    const isEncoderFatalError = (e: unknown) =>
        e instanceof Error && /Encoding error|Flushing error|EncodingError|OperationError/i.test(`${e.name} ${e.message}`);

    // Now that a sealed MP4 is written to disk as it is produced, a failed or cancelled export
    // leaves a truncated, unplayable .mp4 at the picker location. Abort the writable BEFORE
    // cancelling the Output: `Output.cancel()` closes the target, which for a
    // FileSystemWritableFileStream would commit the partial file.
    const cleanupFailedPass = async () => {
        if (writableStream) {
            try {
                await writableStream.abort();
            } catch {
                // Already closed/committed: nothing left to discard.
            }
            writableStream = null;
        }
        // Force the still-configured VideoEncoder closed instead of leaving it holding frames.
        await activeOutput?.cancel().catch(() => { });
        activeOutput = null;
    };

    try {
        try {
            output = await runEncodingPass("prefer-hardware", target);
        } catch (error) {
            if (cancellation.cancelled) throw error;
            console.warn(
                "Hardware encoding unavailable, using software encoding.",
                isEncoderFatalError(error) ? "(encoder reported an internal error)" : error,
            );
            await cleanupFailedPass();
            // The dead encoder may still be tearing down asynchronously; give the browser a beat
            // before a second H.264 session is configured.
            await new Promise((resolve) => setTimeout(resolve, 400));
            const retryTarget = new BufferTarget();
            usedDirectToDisk = false;
            output = await runEncodingPass("prefer-software", retryTarget);
        }

        if (cancellation.cancelled) throw new Error("Export cancelled");

        setProgress({
            status: "finalizing",
            progress: 96,
            message: "Finalizing MP4 file...",
        });
        await output.finalize();
    } catch (error) {
        await cleanupFailedPass();
        throw error;
    }
    // `finalize()` closed and committed the writable; drop our handles so the cleanup helper never
    // touches either again.
    activeOutput = null;
    writableStream = null;

    playExportCompleteChime();

    if (usedDirectToDisk) {
        setProgress({
            status: "complete",
            progress: 100,
            message: "Direct to disk export completed!",
        });
    } else {
        const buffer = (output.target as BufferTarget).buffer;
        if (!buffer) throw new Error("Failed to generate the MP4 file");
        const blob = new Blob([buffer], { type: "video/mp4" });
        downloadBlob(blob, `kamalvid-${width}x${height}.mp4`);
        setProgress({
            status: "complete",
            progress: 100,
            message: "Export completed!",
        });
    }
}

async function exportWithFFmpegGif(
    video: HTMLVideoElement,
    canvasHandle: VideoCanvasHandle,
    canvas: HTMLCanvasElement,
    duration: number,
    trimStart: number,
    fps: number,
    width: number,
    height: number,
    setProgress: (p: ExportProgress) => void,
    cancellation: CancellationToken,
    speed: number = 1,
    videoClips?: VideoTrackClip[],
): Promise<void> {
    const ffmpeg = new FFmpeg();
    const outputDuration = duration / speed;
    const totalFrames = Math.ceil(outputDuration * fps);
    const sourceTrimStart = resolveClipTrimStart(videoClips, trimStart);
    try {
        if (cancellation.cancelled) throw new Error("Export cancelled");

        setProgress({ status: "preparing", progress: 3, message: "Loading GIF export engine..." });

        const baseURL = `${window.location.origin}/ffmpeg`;

        await ffmpeg.load({
            coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
            wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
        });

        setProgress({ status: "encoding", progress: 8, message: `Capturing ${totalFrames} frames...` });

        video.pause();
        video.currentTime = sourceTrimStart;
        await waitForVideoFrame(video);
        for (let i = 0; i < totalFrames; i++) {
            if (cancellation.cancelled) throw new Error("Export cancelled");
            const outputTime = i / fps;
            const contentOffset = Math.min(outputTime * speed, duration - 0.001);
            const timelineTime = trimStart + contentOffset;
            await canvasHandle.drawFrame(true, timelineTime);
            const nextI = i + 1;
            if (nextI < totalFrames) {
                const nextContentOffset = Math.min((nextI / fps) * speed, duration - 0.001);
                video.currentTime = sourceTrimStart + nextContentOffset;
            }

            const blob = await canvasToBlobFast(canvas);
            const data = await blobToUint8Array(blob);
            await ffmpeg.writeFile(`frame${String(i).padStart(5, "0")}.jpg`, data);

            if (i % 10 === 0 || i === totalFrames - 1) {
                const progress = 8 + Math.round((i / totalFrames) * 50);
                setProgress({
                    status: "encoding",
                    progress,
                    message: `Capturing frame ${i + 1}/${totalFrames}...`,
                });
            }

            if (nextI < totalFrames) {
                await waitForVideoFrame(video);
            }
        }

        setProgress({ status: "finalizing", progress: 60, message: "Generating optimal color palette..." });

        await ffmpeg.exec([
            "-f", "image2",
            "-framerate", String(fps),
            "-i", "frame%05d.jpg",
            "-vf", `scale=${width}:${height}:flags=lanczos,palettegen=stats_mode=diff:max_colors=256`,
            "palette.png",
        ]);

        if (cancellation.cancelled) throw new Error("Export cancelled");

        setProgress({ status: "finalizing", progress: 78, message: "Synthesizing animated GIF..." });

        await ffmpeg.exec([
            "-f", "image2",
            "-framerate", String(fps),
            "-i", "frame%05d.jpg",
            "-i", "palette.png",
            "-lavfi", `scale=${width}:${height}:flags=lanczos [scaled]; [scaled][1:v] paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
            "output.gif",
        ]);

        setProgress({ status: "finalizing", progress: 94, message: "Downloading GIF..." });

        const gifData = (await ffmpeg.readFile("output.gif")) as Uint8Array;
        const gifBlob = new Blob([new Uint8Array(gifData)], { type: "image/gif" });
        downloadBlob(gifBlob, `kamalvid-${width}x${height}.gif`);

        setProgress({ status: "complete", progress: 100, message: "GIF exported successfully!" });

    } finally {
        if (ffmpeg.loaded) {
            try {
                await ffmpeg.deleteFile("output.gif");
                await ffmpeg.deleteFile("palette.png");
                for (let i = 0; i < totalFrames; i++) {
                    await ffmpeg.deleteFile(`frame${String(i).padStart(5, "0")}.jpg`);
                }
            } catch (e) {
                console.warn("Error cleaning up temporary FFmpeg files", e);
            }
        }
    }
}

async function exportWithFFmpegWebM(
    video: HTMLVideoElement,
    canvasHandle: VideoCanvasHandle,
    canvas: HTMLCanvasElement,
    duration: number,
    trimStart: number,
    fps: number,
    width: number,
    height: number,
    setProgress: (p: ExportProgress) => void,
    cancellation: CancellationToken,
    speed: number = 1,
    settings?: ExportSettings,
): Promise<void> {
    const ffmpeg = new FFmpeg();
    const outputDuration = duration / speed;
    const totalFrames = Math.ceil(outputDuration * fps);
    const sourceTrimStart = resolveClipTrimStart(settings?.videoClips, trimStart);
    setProgress({ status: "preparing", progress: 3, message: "Loading WebM engine..." });
    const ffmpegBase = `${window.location.origin}/ffmpeg`;
    await ffmpeg.load({
        coreURL: await toBlobURL(`${ffmpegBase}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${ffmpegBase}/ffmpeg-core.wasm`, "application/wasm"),
    });
    video.pause();
    video.currentTime = sourceTrimStart;
    await waitForVideoFrame(video);
    for (let i = 0; i < totalFrames; i++) {
        if (cancellation.cancelled) throw new Error("Export cancelled");
        const outputTime = i / fps;
        const contentOffset = Math.min(outputTime * speed, duration - 0.001);
        const timelineTime = trimStart + contentOffset;
        await canvasHandle.drawFrame(true, timelineTime);
        const nextI = i + 1;
        if (nextI < totalFrames) {
            const nextContentOffset = Math.min((nextI / fps) * speed, duration - 0.001);
            video.currentTime = sourceTrimStart + nextContentOffset;
        }

        const blob = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob(b => b ? resolve(b) : reject(), "image/webp", 0.95)
        );
        const data = new Uint8Array(await blob.arrayBuffer());
        await ffmpeg.writeFile(`frame${String(i).padStart(5, "0")}.webp`, data);

        if (i % 10 === 0 || i === totalFrames - 1) {
            setProgress({
                status: "encoding",
                progress: 8 + Math.round((i / totalFrames) * 60),
                message: `[Step 1/2] Saving frame ${i + 1} of ${totalFrames}...`,
            });
        }

        if (nextI < totalFrames) {
            await waitForVideoFrame(video);
        }
    }

    ffmpeg.on("progress", ({ progress }) => {
        if (progress > 0) {
            const encodingProgress = 70 + Math.round(progress * 20);
            setProgress({
                status: "finalizing",
                progress: Math.min(encodingProgress, 90),
                message: `[Step 2/2] Encoding VP8 with transparency...`,
            });
        }
    });

    setProgress({ status: "finalizing", progress: 70, message: "[Step 2/2] Starting VP8 encoding..." });

    try {
        await ffmpeg.exec([
            "-f", "image2",
            "-framerate", String(fps),
            "-i", "frame%05d.webp",
            "-c:v", "libvpx",
            "-auto-alt-ref", "0",
            "-b:v", "2M",
            "-vf", "format=yuva420p",
            "output.webm",
        ]);
    } finally {
        try {
            for (let i = 0; i < totalFrames; i++) {
                await ffmpeg.deleteFile(`frame${String(i).padStart(5, "0")}.webp`);
            }
        } catch { }
    }

    setProgress({ status: "finalizing", progress: 94, message: "Preparing download..." });

    const webmData = (await ffmpeg.readFile("output.webm")) as Uint8Array;
    const webmBlob = new Blob([new Uint8Array(webmData)], { type: "video/webm" });

    try { await ffmpeg.deleteFile("output.webm"); } catch { }

    downloadBlob(webmBlob, `kamalvid-${width}x${height}.webm`);

    setProgress({ status: "complete", progress: 100, message: "Transparent WebM exported!" });
}
