"use client";

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useConvexAuth } from 'convex/react';
import { useAuthToken } from "@convex-dev/auth/react";
import { useChat } from '@ai-sdk/react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../convex/_generated/api';
import { EditorGraph } from './editor-graph';
import { Button } from './ui/button';
import { Sparkles, Plus } from 'lucide-react';
import { Attachment } from 'ai';
import { MultimodalInput } from './chat/multimodal-input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from './ui/select';
import { Id } from '@/convex/_generated/dataModel';
import { ProjectCreationModal } from './project-creation-modal';
import { Message, ThinkingMessage } from './chat/message';

export function ChatOverlay() {
    const { isAuthenticated, isLoading } = useConvexAuth();
    const router = useRouter();
    const token = useAuthToken();

    const [attachments, setAttachments] = useState<Array<Attachment>>([]);
    const [currentThreadId, setCurrentThreadId] = useState<string | undefined>();
    const [currentProjectId, setCurrentProjectId] = useState<Id<"projects"> | undefined>();
    const [isCreatingThread, setIsCreatingThread] = useState(false);
    const [isCreatingProject, setIsCreatingProject] = useState(false);
    const [selectedNode, setSelectedNode] = useState<string | null>(null);
    const [highlightedNodes, setHighlightedNodes] = useState<Set<string>>(new Set());
    const [showAssistantMessage, setShowAssistantMessage] = useState(false);

    const [showOnboarding, setShowOnboarding] = useState(false);
    const [isOnboardingMode, setIsOnboardingMode] = useState(false);
    const [showProjectModal, setShowProjectModal] = useState(false);
    const [showTimeline, setShowTimeline] = useState(false);
    
    // Chat scroll management
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Convex mutations and queries  
    const createProject = useMutation(api.projects.create);
    const allProjects = useQuery(api.projects.list);
    // const currentProject = useQuery(
    //     api.projects.get,
    //     currentProjectId ? { id: currentProjectId as Id<"projects"> } : "skip"
    // );
    const createThread = useMutation(api.chat.createThread);
    const projectThreads = useQuery(
        api.threadMetadata?.getThreadsForProject,
        currentProjectId ? { projectId: currentProjectId as Id<"projects"> } : "skip"
    );

    useEffect(() => {
        // When the list of projects loads, decide what to do.
        if (allProjects !== undefined && !currentProjectId && !isCreatingProject) {
            if (allProjects.length > 0) {
                // If there are projects, select the latest one.
                setCurrentProjectId(allProjects[0]._id);
            }
            // If there are no projects, user will need to create one via the modal
        }
    }, [allProjects, currentProjectId, isCreatingProject]);

    // Remove this useEffect since we're not using active threads anymore

    // When project changes, select the most recent thread (first in list)
    useEffect(() => {
        if (currentProjectId && projectThreads && projectThreads.length > 0) {
            const mostRecentThread = projectThreads[0]; // threads are ordered by creation time

            // Only auto-select if no thread is currently selected
            if (mostRecentThread && !currentThreadId) {
                setCurrentThreadId(mostRecentThread.threadId);
            }
        }
    }, [currentProjectId, projectThreads]);

    // Check for first-time user and show onboarding
    useEffect(() => {
        if (isAuthenticated && currentThreadId) {
            const hasCompletedOnboarding = localStorage.getItem('foresight-onboarding-completed');
            if (!hasCompletedOnboarding) {
                setShowOnboarding(true);
                setIsOnboardingMode(true);
            }
        }
    }, [isAuthenticated, currentThreadId]);

    const handleOnboardingComplete = () => {
        localStorage.setItem('foresight-onboarding-completed', 'true');
        setShowOnboarding(false);
        setIsOnboardingMode(false);

        // Trigger initial onboarding conversation
        setTimeout(() => {
            append({
                role: 'user',
                content: 'Hi! I just completed the onboarding. Can you help me get started by asking me about my life to build my life graph?'
            });
        }, 500);
    };

    const { messages, input, setInput, handleSubmit, setMessages, append, status, stop } = useChat({
        id: currentThreadId,
        experimental_throttle: 100,
        sendExtraMessageFields: true,
        // The API endpoint must be declared in an env var
        api: process.env.NEXT_PUBLIC_CHAT_API!,
        experimental_prepareRequestBody: (body) => ({
            id: currentThreadId!,
            projectId: currentProjectId!,
            messages: body.messages,
            phase: isOnboardingMode ? 'onboarding' : 'normal', 
        }),
        headers: {
            Authorization: `Bearer ${token}`,
        },
    });

    // Auto-scroll to bottom when messages change
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, status]);

    const handleCreateNewProject = async (projectData: { name: string; description: string; status: string }) => {
        setIsCreatingProject(true);
        try {
            // Create new project with proper status type
            const newProjectId = await createProject({
                name: projectData.name,
                description: projectData.description,
                status: "draft" as const,
            });

            // Create thread for the project
            const { threadId: newThreadId } = await createThread({ projectId: newProjectId });

            setCurrentProjectId(newProjectId);
            setCurrentThreadId(newThreadId);
            // useChat will re-initialize with the new threadId
        } finally {
            setIsCreatingProject(false);
        }
    };

    const handleCreateNewThread = async () => {
        if (!currentProjectId) return;

        setIsCreatingThread(true);
        try {
            // Create new thread
            const { threadId: newThreadId } = await createThread({ projectId: currentProjectId as Id<"projects"> });
            setCurrentThreadId(newThreadId);
            // useChat will re-initialize with the new threadId
        } finally {
            setIsCreatingThread(false);
        }
    };

    const lastMessage = messages.length > 0 ? messages[messages.length - 1] : undefined;

    // Handle node selection from graph
    const handleNodeSelect = useCallback((nodeId: string, nodeData: any) => {
        setSelectedNode(nodeId);
        setHighlightedNodes(new Set([nodeId]));
    }, []);

    useEffect(() => {
        let hideTimer: NodeJS.Timeout;

        if (lastMessage?.role === 'assistant') {
            setShowAssistantMessage(true);
            if (status === 'ready') {
                hideTimer = setTimeout(() => {
                    setShowAssistantMessage(false);
                }, 5000);
            }
        } else {
            setShowAssistantMessage(false);
        }

        return () => {
            if (hideTimer) {
                clearTimeout(hideTimer);
            }
        };
    }, [lastMessage, status]);

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen text-white">
                <div className="text-gray-400">Loading video editor...</div>
            </div>
        );
    }

    // If no projects exist, show create project message
    if (allProjects !== undefined && allProjects.length === 0) {
        return (
            <div className="h-dvh w-full relative flex items-center justify-center">
                <div className="text-center space-y-6">
                    <div className="flex items-center justify-center gap-3 mb-8">
                        <Sparkles className="h-12 w-12 text-blue-400" />
                        <h1 className="text-4xl font-bold text-white">Video Cursor</h1>
                    </div>
                    <p className="text-xl text-gray-300 max-w-md">
                        Welcome! Create your first video project to get started.
                    </p>
                    <Button
                        onClick={() => setShowProjectModal(true)}
                        disabled={isCreatingProject}
                        className="bg-green-600 hover:bg-green-700 text-white"
                    >
                        {isCreatingProject ? 'Creating...' : 'Create New Project'}
                    </Button>
                </div>

                {/* Project Creation Modal */}
                <ProjectCreationModal
                    open={showProjectModal}
                    onOpenChange={setShowProjectModal}
                    onCreateProject={handleCreateNewProject}
                    isCreating={isCreatingProject}
                />
            </div>
        );
    }

    if (!currentThreadId || !currentProjectId) {
        return (
            <div className="flex items-center justify-center min-h-screen text-white">
                <div className="text-gray-400">Loading video editor...</div>
            </div>
        );
    }

    // Authentication check
    if (!isAuthenticated) {
        return (
            <div className="min-h-screen text-white flex items-center justify-center">
                <div className="text-center space-y-6">
                    <div className="flex items-center justify-center gap-3 mb-8">
                        <Sparkles className="h-12 w-12 text-blue-400" />
                        <h1 className="text-4xl font-bold">Video Cursor</h1>
                    </div>
                    <p className="text-xl text-gray-300 max-w-md">
                        AI-powered video editing and creation
                    </p>
                    <Button
                        onClick={() => router.push("/signin")}
                        className="bg-green-600 hover:bg-green-700 text-white"
                    >
                        Sign In to Continue
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div className="h-dvh w-full flex bg-black text-white overflow-hidden">
            {/* Left Chat Sidebar */}
            <div className="w-80 min-w-80 flex flex-col bg-zinc-900 border-r border-zinc-700 md:w-80 sm:w-72 max-sm:w-full max-sm:absolute max-sm:z-30 max-sm:inset-y-0 max-sm:left-0 max-sm:shadow-xl max-sm:bg-zinc-900">
                {/* Chat Header */}
                <div className="p-4 border-b border-zinc-700 bg-zinc-800/50">
                    <div className="flex flex-col gap-3">
                        {/* Project Selection */}
                        <div className="flex flex-col gap-1">
                            <span className="text-xs text-zinc-400 font-medium">Project</span>
                            <div className="flex items-center gap-2">
                                <Select
                                    value={currentProjectId || ""}
                                    onValueChange={(value) => {
                                        if (value === "new") {
                                            setShowProjectModal(true);
                                        } else {
                                            setCurrentProjectId(value as Id<"projects">);
                                            setCurrentThreadId(undefined);
                                        }
                                    }}
                                >
                                    <SelectTrigger className="flex-1 bg-zinc-800 border-zinc-600 text-white text-sm">
                                        <SelectValue placeholder="Select project..." />
                                    </SelectTrigger>
                                    <SelectContent className="bg-zinc-800 border-zinc-600">
                                        {allProjects?.map((project) => (
                                            <SelectItem
                                                key={project._id}
                                                value={project._id}
                                                className="text-white hover:bg-zinc-700"
                                            >
                                                {project.name}
                                            </SelectItem>
                                        ))}
                                        <SelectItem
                                            value="new"
                                            className="text-emerald-400 hover:bg-zinc-700"
                                        >
                                            + Create New Project
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setShowProjectModal(true)}
                                    disabled={isCreatingProject}
                                    className="px-2 bg-zinc-800 border-zinc-600 text-white hover:bg-zinc-700"
                                    title="New Project"
                                >
                                    <Plus className="h-3 w-3" />
                                </Button>
                            </div>
                        </div>

                        {/* Thread Selection */}
                        {currentProjectId && (
                            <div className="flex flex-col gap-1">
                                <span className="text-xs text-zinc-400 font-medium">Thread</span>
                                <div className="flex items-center gap-2">
                                    <Select
                                        value={currentThreadId || ""}
                                        onValueChange={(value) => {
                                            if (value === "new") {
                                                handleCreateNewThread();
                                            } else {
                                                setCurrentThreadId(value);
                                            }
                                        }}
                                    >
                                        <SelectTrigger className="flex-1 bg-zinc-800 border-zinc-600 text-white text-sm">
                                            <SelectValue placeholder="Select thread..." />
                                        </SelectTrigger>
                                        <SelectContent className="bg-zinc-800 border-zinc-600">
                                            {projectThreads?.map((threadMeta) => (
                                                <SelectItem
                                                    key={threadMeta._id}
                                                    value={threadMeta.threadId}
                                                    className="text-white hover:bg-zinc-700"
                                                >
                                                    {threadMeta.title || `Thread ${threadMeta.threadId.slice(-4)}`}
                                                </SelectItem>
                                            ))}
                                            <SelectItem
                                                value="new"
                                                className="text-emerald-400 hover:bg-zinc-700"
                                            >
                                                + New Thread
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={handleCreateNewThread}
                                        disabled={isCreatingThread || !currentProjectId}
                                        className="px-2 bg-zinc-800 border-zinc-600 text-white hover:bg-zinc-700"
                                        title="New Thread"
                                    >
                                        <Plus className="h-3 w-3" />
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Chat Messages */}
                <div className="flex-1 overflow-y-auto">
                    <div className="p-2">
                        {messages.length === 0 ? (
                            <div className="flex items-center justify-center h-32 text-zinc-500 text-sm">
                                Start a conversation...
                            </div>
                        ) : (
                            <div className="space-y-1">
                                {messages.map((message) => (
                                    <Message
                                        key={message.id}
                                        message={message}
                                        isLoading={false}
                                        isLatestMessage={false}
                                    />
                                ))}
                                {/* Show thinking message for latest user message */}
                                {status === 'submitted' && messages.length > 0 && messages[messages.length - 1].role === 'user' && (
                                    <ThinkingMessage />
                                )}
                                <div ref={messagesEndRef} />
                            </div>
                        )}
                    </div>
                </div>

                {/* Chat Input */}
                <div className="p-4 border-t border-zinc-700">
                    <MultimodalInput
                        chatId={currentThreadId!}
                        projectId={currentProjectId!}
                        input={input}
                        setInput={setInput}
                        handleSubmit={handleSubmit}
                        messages={messages}
                        setMessages={setMessages}
                        append={append}
                        status={status}
                        stop={stop}
                        attachments={attachments}
                        setAttachments={setAttachments}
                        selectedVisibilityType="private"
                    />
                </div>
            </div>

            {/* Right Canvas Area */}
            <div className="flex-1 relative max-sm:w-full">
                {/* Editor Graph */}
                <EditorGraph
                    threadId={currentThreadId}
                    projectId={currentProjectId}
                    onNodeSelect={handleNodeSelect}
                    highlightedNodes={highlightedNodes}
                    selectedNode={selectedNode}
                    showTimeline={showTimeline}
                    setShowTimeline={setShowTimeline}
                />
            </div>

            {/* Project Creation Modal */}
            <ProjectCreationModal
                open={showProjectModal}
                onOpenChange={setShowProjectModal}
                onCreateProject={handleCreateNewProject}
                isCreating={isCreatingProject}
            />
        </div>
    );
} 