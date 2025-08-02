import { query, mutation, internalAction } from "./_generated/server";
import { v } from "convex/values";
import { vAsset } from "./validators";
import { api } from "./_generated/api";
import { r2 } from "./upload";

// Create a new asset (decoupled from node creation)
export const create = mutation({
    args: vAsset,
    handler: async (ctx, args) => {
        // Just insert the asset - no automatic node creation
        const assetId = await ctx.db.insert("assets", args);
        return assetId;
    },
});

// Get an asset by ID
export const get = query({
    args: { id: v.id("assets") },
    handler: async (ctx, args) => {
        return await ctx.db.get(args.id);
    },
});

// Get an asset by R2 key
export const getByKey = query({
    args: { key: v.string() },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("assets")
            .withIndex("by_key", (q) => q.eq("key", args.key))
            .unique();
    },
});

// List all assets for a project
export const listByProject = query({
    args: { projectId: v.id("projects") },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("assets")
            .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
            .order("desc")
            .collect();
    },
});

// List assets by project and type
export const listByProjectAndType = query({
    args: {
        projectId: v.id("projects"),
        type: v.union(
            v.literal("video"),
            v.literal("audio"),
            v.literal("image"),
            v.literal("text"),
            v.literal("other")
        ),
    },
    handler: async (ctx, args) => {
        return await ctx.db
            .query("assets")
            .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
            .filter((q) => q.eq(q.field("type"), args.type))
            .order("desc")
            .collect();
    },
});

// Update an asset
export const update = mutation({
    args: {
        id: v.id("assets"),
        name: v.optional(v.string()),
        description: v.optional(v.string()),
        metadata: v.optional(v.object({
            duration: v.optional(v.number()),
            width: v.optional(v.number()),
            height: v.optional(v.number()),
            size: v.optional(v.number()),
            mimeType: v.optional(v.string()),
            // Generation metadata for artifacts
            generationPrompt: v.optional(v.string()),
            generationModel: v.optional(v.string()),
            generationParams: v.optional(v.any()),
            analysis: v.optional(v.object({
                quickSummary: v.optional(v.string()),
                detailedSummary: v.optional(v.string()),
                analyzedAt: v.optional(v.number()),
                analysisModel: v.optional(v.string()),
            })),
            transcription: v.optional(v.object({
                srt: v.string(),              // Full SRT format content
                rawTranscription: v.any(),    // Raw API response
                duration: v.number(),         // Audio duration
                transcribedAt: v.number(),    // Timestamp when transcribed
                model: v.string(),           // "whisper-1" or "memories.ai"
            })),
            // Video splitting metadata
            trimStart: v.optional(v.number()), // Start time for trimmed segments (seconds)
            trimEnd: v.optional(v.number()),   // End time for trimmed segments (seconds)
            // memories.ai integration
            memoriesAiId: v.optional(v.string()), // memories.ai asset ID for future reference
        })),
    },
    handler: async (ctx, args) => {
        const { id, ...updates } = args;
        return await ctx.db.patch(id, updates);
    },
});

// Update asset description
export const updateDescription = mutation({
    args: {
        id: v.id("assets"),
        description: v.string(),
    },
    handler: async (ctx, args) => {
        return await ctx.db.patch(args.id, { description: args.description });
    },
});

// Delete an asset
export const remove = mutation({
    args: { id: v.id("assets") },
    handler: async (ctx, args) => {
        return await ctx.db.delete(args.id);
    },
});

// Refresh all URLs for a project's assets
export const refreshProjectUrls = mutation({
    args: { projectId: v.id("projects") },
    handler: async (ctx, args) => {
        // Get all assets for the project
        const assets = await ctx.db
            .query("assets")
            .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
            .collect();

        let refreshedCount = 0;

        // Update each asset with a fresh URL
        for (const asset of assets) {
            try {
                // Generate fresh URL with 1 day expiration
                const freshUrl = await r2.getUrl(asset.key, { expiresIn: 60 * 60 * 24 });

                // Update the asset with the new URL
                await ctx.db.patch(asset._id, { url: freshUrl });
                refreshedCount++;
            } catch (error) {
                console.error(`Failed to refresh URL for asset ${asset._id}:`, error);
                // Continue with other assets even if one fails
            }
        }

        return {
            message: `Refreshed ${refreshedCount} asset URLs`,
            refreshedCount,
            totalAssets: assets.length
        };
    },
});

// Helper function to convert Whisper word timestamps to SRT format with 5-second groupings
function convertToSRT(words: any[]): string {
    if (!words || words.length === 0) return "";

    const captions: { start: number; end: number; text: string }[] = [];
    let currentCaption = { start: words[0].start, end: words[0].end, text: words[0].word };

    for (let i = 1; i < words.length; i++) {
        const word = words[i];
        const timeDiff = word.start - currentCaption.start;

        // If we've reached 5 seconds or this is the last word, finalize current caption
        if (timeDiff >= 5.0 || i === words.length - 1) {
            currentCaption.end = word.end;
            if (i === words.length - 1) {
                currentCaption.text += ` ${word.word}`;
            }
            captions.push(currentCaption);

            // Start new caption if not the last word
            if (i < words.length - 1) {
                currentCaption = { start: word.start, end: word.end, text: word.word };
            }
        } else {
            // Add word to current caption
            currentCaption.text += ` ${word.word}`;
            currentCaption.end = word.end;
        }
    }

    // Convert to SRT format
    return captions.map((caption, index) => {
        const startTime = formatSRTTime(caption.start);
        const endTime = formatSRTTime(caption.end);
        return `${index + 1}\n${startTime} --> ${endTime}\n${caption.text.trim()}\n`;
    }).join('\n');
}

// Helper function to format time for SRT (HH:MM:SS,mmm)
function formatSRTTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const milliseconds = Math.floor((seconds % 1) * 1000);

    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${milliseconds.toString().padStart(3, '0')}`;
}

// Analyze uploaded asset content using memories.ai
export const analyzeAsset = internalAction({
    args: {
        assetId: v.id("assets"),
    },
    handler: async (ctx, args) => {
        try {
            const asset = await ctx.runQuery(api.assets.get, { id: args.assetId });
            if (!asset) {
                throw new Error("Asset not found");
            }

            // Only analyze visual content
            if (!asset.type || !["image", "video"].includes(asset.type)) {
                return;
            }

            console.log(`Analyzing ${asset.type}: ${asset.name} with memories.ai`);

            const memoriesApiKey = process.env.MEMORIES_AI_API_KEY;
            if (!memoriesApiKey) {
                throw new Error("MEMORIES_AI_API_KEY environment variable not set");
            }

            try {
                // Upload the asset to memories.ai
                console.log(`Uploading ${asset.type} to memories.ai: ${asset.url}`);
                
                // Fetch the file from the URL
                const response = await fetch(asset.url);
                if (!response.ok) {
                    throw new Error(`Failed to fetch ${asset.type}: ${response.status} ${response.statusText}`);
                }

                const blob = await response.blob();
                console.log(`${asset.type} blob size: ${blob.size} bytes, type: ${blob.type}`);

                if (blob.size === 0) {
                    throw new Error(`${asset.type} file is empty`);
                }

                // Create form data for upload
                const formData = new FormData();
                const file = new File([blob], asset.name, {
                    type: blob.type || asset.metadata?.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg')
                });
                formData.append('file', file);

                // Upload to memories.ai
                const uploadResponse = await fetch('https://api.memories.ai/serve/api/video/upload', {
                    method: 'POST',
                    headers: {
                        'Authorization': memoriesApiKey,
                    },
                    body: formData,
                });

                if (!uploadResponse.ok) {
                    const errorText = await uploadResponse.text();
                    throw new Error(`memories.ai upload failed: ${uploadResponse.status} - ${errorText}`);
                }

                const memoriesResult = await uploadResponse.json();
                console.log(`memories.ai upload response:`, memoriesResult);

                // Extract analysis data from memories.ai response
                let analysisData = null;
                let transcriptionData = null;

                // Process memories.ai response (adjust based on actual API response structure)
                if (memoriesResult.analysis || memoriesResult.description) {
                    const analysisText = memoriesResult.analysis || memoriesResult.description || '';
                    analysisData = {
                        quickSummary: analysisText.substring(0, 200),
                        detailedSummary: analysisText,
                        analyzedAt: Date.now(),
                        analysisModel: "memories.ai",
                    };
                    console.log(`Analysis data created from memories.ai: ${analysisData.quickSummary}`);
                }

                // Check if memories.ai provides transcription for videos
                if (asset.type === "video" && memoriesResult.transcription) {
                    const transcription = memoriesResult.transcription;
                    console.log(`Transcription received from memories.ai for ${asset.name}`);

                    // Convert memories.ai transcription format to SRT if needed
                    const srt = transcription.srt || (transcription.words ? convertToSRT(transcription.words) : '');
                    
                    transcriptionData = {
                        srt,
                        rawTranscription: transcription,
                        duration: transcription.duration || 0,
                        transcribedAt: Date.now(),
                        model: "memories.ai",
                    };
                    console.log(`Successfully created transcription data for ${asset.name}`);
                }

                // Store memories.ai ID if provided for future reference
                const memoriesId = memoriesResult.id || memoriesResult.video_id || memoriesResult.asset_id;

                // Update asset with analysis and transcription
                const currentMetadata = asset.metadata || {};
                const updatedMetadata = {
                    ...currentMetadata,
                    ...(analysisData && { analysis: analysisData }),
                    ...(transcriptionData && { transcription: transcriptionData }),
                    ...(memoriesId && { memoriesAiId: memoriesId }),
                };

                // Only update if we have new data to add
                if (analysisData || transcriptionData || memoriesId) {
                    await ctx.runMutation(api.assets.update, {
                        id: args.assetId,
                        metadata: updatedMetadata
                    });

                    const completedTasks = [];
                    if (analysisData) completedTasks.push("visual analysis");
                    if (transcriptionData) completedTasks.push("transcription");

                    console.log(`Successfully completed ${completedTasks.join(" and ")} for ${asset.type}: ${asset.name} using memories.ai`);
                } else {
                    console.warn(`No analysis data generated from memories.ai for ${asset.type}: ${asset.name}`);
                }
            } catch (error) {
                console.error(`memories.ai analysis failed for ${asset.name}:`, error);
                throw error;
            }
        } catch (error) {
            console.error("Failed to analyze asset:", error);
        }
    },
}); 