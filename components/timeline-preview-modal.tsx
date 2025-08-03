import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Player } from "@remotion/player";
import { TimelineComposition, TimelineCompositionSchema } from "../remotion/timeline-composition";
import { z } from "zod";

interface TimelinePreviewModalProps {
    isOpen: boolean;
    onClose: () => void;
    composition: {
        timelineData: {
            tracks: any[];
            duration: number;
            timelineScale: number;
            compositionFilters?: any;
        };
    };
    title?: string;
}

export function TimelinePreviewModal({
    isOpen,
    onClose,
    composition,
    title = "Timeline Preview"
}: TimelinePreviewModalProps) {
    // Build the timeline props from the composition
    const timelineProps: z.infer<typeof TimelineCompositionSchema> = {
        timelineData: composition.timelineData,
        backgroundColor: '#1a1a1a',
        masterVolume: 1,
        renderQuality: 'preview' as const,
        maxConcurrentAssets: 10,
        enableLayerCulling: true,
    };

    // Calculate video dimensions and timing
    const fps = 30;
    const durationInFrames = Math.ceil(composition.timelineData.duration * fps);
    const videoWidth = 1920;
    const videoHeight = 1080;

    // Check if we have any content to preview
    const hasContent = composition.timelineData.tracks.some(track => track.items && track.items.length > 0);

    if (!hasContent || composition.timelineData.duration === 0) {
        return (
            <Dialog open={isOpen} onOpenChange={onClose}>
                <DialogContent className="min-w-[85vw] max-w-[85vw] max-w-6xl w-[90vw] h-[80vh] max-h-none">
                    <DialogHeader>
                        <DialogTitle>{title}</DialogTitle>
                    </DialogHeader>
                    <div className="flex-1 flex items-center justify-center bg-zinc-900 rounded-lg">
                        <div className="text-center text-zinc-400">
                            <p className="text-lg font-medium">No timeline content to preview</p>
                            <p className="text-sm mt-1">The composition doesn't contain any items.</p>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="min-w-[85vw] max-w-[85vw] max-w-6xl w-[90vw] h-[80vh] max-h-none">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                </DialogHeader>
                <div className="flex-1 min-h-0 flex items-center justify-center">
                    <div className="w-full h-full max-h-full" style={{ aspectRatio: '16/9' }}>
                        <Player
                            component={TimelineComposition}
                            inputProps={timelineProps}
                            durationInFrames={durationInFrames}
                            fps={fps}
                            compositionHeight={videoHeight}
                            compositionWidth={videoWidth}
                            style={{
                                width: "100%",
                                height: "100%",
                                maxWidth: "100%",
                                maxHeight: "100%",
                                objectFit: "contain"
                            }}
                            controls
                            autoPlay={false}
                            loop={false}
                        />
                    </div>
                </div>
                <div className="mt-4 text-sm text-zinc-400 flex-shrink-0">
                    <p>Duration: {Math.round(composition.timelineData.duration)}s • Tracks: {composition.timelineData.tracks.length} • Resolution: {videoWidth}x{videoHeight}</p>
                </div>
            </DialogContent>
        </Dialog>
    );
}