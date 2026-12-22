import {
    Button,
    Divider,
    Group,
    Modal,
    Paper,
    Select,
    Stack,
    Text,
    Textarea,
    TextInput,
    TypographyStylesProvider,
} from "@mantine/core";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-shell";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface ContactMaintenanceModalProps {
    opened: boolean;
    onClose: () => void;
}

type IssueType = "bug" | "improvement" | "feature";

interface GithubAuthStatus {
    authenticated: boolean;
    username: string | null;
    message: string | null;
}

interface DeviceFlowStart {
    userCode: string;
    verificationUri: string;
    expiresIn: number;
    interval: number;
}

interface DeviceFlowPoll {
    status: string;
    retryAfterSeconds: number | null;
    username: string | null;
    message: string | null;
}

interface GithubIssueCreated {
    number: number;
    title: string;
    htmlUrl: string;
}

export default function ContactMaintenanceModal({
    opened,
    onClose,
}: ContactMaintenanceModalProps) {
    const [issueType, setIssueType] = useState<IssueType | null>(null);
    const [previewMode, setPreviewMode] = useState(false);

    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [steps, setSteps] = useState("");
    const [priority, setPriority] = useState<string | null>(null);
    const [categories, setCategories] = useState("");

    const [githubAuthStatus, setGithubAuthStatus] =
        useState<GithubAuthStatus | null>(null);
    const [authLoading, setAuthLoading] = useState(false);
    const [authError, setAuthError] = useState<string | null>(null);
    const [authMessage, setAuthMessage] = useState<string | null>(null);
    const [deviceFlow, setDeviceFlow] = useState<DeviceFlowStart | null>(null);
    const [codeCopied, setCodeCopied] = useState(false);

    const [submitting, setSubmitting] = useState(false);
    const [submissionError, setSubmissionError] = useState<string | null>(null);
    const [createdIssue, setCreatedIssue] =
        useState<GithubIssueCreated | null>(null);

    const githubUsername = githubAuthStatus?.authenticated
        ? githubAuthStatus.username
        : null;

    // Check the saved GitHub session whenever the modal opens.
    useEffect(() => {
        if (!opened) return;

        let active = true;

        const checkGithubStatus = async () => {
            setAuthLoading(true);
            setAuthError(null);

            try {
                const status = await invoke<GithubAuthStatus>(
                    "get_github_auth_status"
                );

                if (active) setGithubAuthStatus(status);
            } catch (error: unknown) {
                if (active) setAuthError(String(error));
            } finally {
                if (active) setAuthLoading(false);
            }
        };

        void checkGithubStatus();

        return () => {
            active = false;
        };
    }, [opened]);

    // Copy the Device Flow code when the user requests it.
    const copyVerificationCode = async (code: string) => {
        try {
            await navigator.clipboard.writeText(code);
            setCodeCopied(true);
            setAuthError(null);
            setAuthMessage("Verification code copied to clipboard.");
        } catch {
            setCodeCopied(false);
            setAuthMessage(
                "Automatic copying failed. Use the Copy Code button below."
            );
        }
    };

    // Start GitHub's Device Flow and open its verification page.
    const handleGithubSignIn = async () => {
        if (authLoading || deviceFlow) return;

        setAuthLoading(true);
        setAuthError(null);
        setAuthMessage(null);

        try {
            const result = await invoke<DeviceFlowStart>(
                "start_github_device_flow"
            );

            setDeviceFlow(result);
            setCodeCopied(false);
            await copyVerificationCode(result.userCode);
            setAuthMessage(
                "Enter the verification code on GitHub to authorise DDT."
            );

            try {
                await open(result.verificationUri);
            } catch {
                setAuthError(
                    "Could not open your browser automatically. Use the GitHub verification link below."
                );
            }
        } catch (error: unknown) {
            setAuthError(String(error));
        } finally {
            setAuthLoading(false);
        }
    };

    // Poll until the user authorises the app, denies access or the code expires.
    useEffect(() => {
        if (!opened || !deviceFlow) return;

        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;

        const pollGithub = async () => {
            try {
                const result = await invoke<DeviceFlowPoll>(
                    "poll_github_device_flow"
                );

                if (cancelled) return;

                if (result.status === "authenticated") {
                    setGithubAuthStatus({
                        authenticated: true,
                        username: result.username,
                        message: null,
                    });
                    setAuthMessage("GitHub account connected successfully.");
                    setAuthError(null);
                    setDeviceFlow(null);
                    return;
                }

                if (result.status === "expired" || result.status === "denied") {
                    setAuthError(
                        result.message ||
                            "GitHub authorisation was not completed."
                    );
                    setDeviceFlow(null);
                    return;
                }

                if (result.status !== "pending") {
                    setAuthError(
                        result.message ||
                            "Unexpected GitHub authentication response."
                    );
                    setDeviceFlow(null);
                    return;
                }

                if (result.message) setAuthMessage(result.message);

                const nextInterval = Math.max(
                    result.retryAfterSeconds ?? deviceFlow.interval,
                    deviceFlow.interval,
                    1
                );

                timer = setTimeout(
                    () => void pollGithub(),
                    nextInterval * 1000
                );
            } catch (error: unknown) {
                if (cancelled) return;

                setAuthError(String(error));
                setDeviceFlow(null);
                void invoke("cancel_github_device_flow").catch(() => {});
            }
        };

        timer = setTimeout(
            () => void pollGithub(),
            Math.max(deviceFlow.interval, 1) * 1000
        );

        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
        };
    }, [opened, deviceFlow]);

    // Cancel an active Device Flow request.
    const handleCancelSignIn = async () => {
        try {
            await invoke("cancel_github_device_flow");
        } catch (error: unknown) {
            setAuthError(String(error));
        }

        setDeviceFlow(null);
        setAuthMessage(null);
    };

    // Remove the saved GitHub credentials from the system keyring.
    const handleGithubLogout = async () => {
        setAuthLoading(true);
        setAuthError(null);

        try {
            await invoke("logout_github");
            setGithubAuthStatus({
                authenticated: false,
                username: null,
                message: null,
            });
            setAuthMessage("You have signed out of GitHub.");
            setDeviceFlow(null);
        } catch (error: unknown) {
            setAuthError(String(error));
        } finally {
            setAuthLoading(false);
        }
    };

    // Clear issue fields after closing or choosing another issue type.
    const resetForm = () => {
        setIssueType(null);
        setTitle("");
        setDescription("");
        setSteps("");
        setPriority(null);
        setCategories("");
        setPreviewMode(false);
        setSubmissionError(null);
        setCreatedIssue(null);
    };

    const handleClose = () => {
        if (deviceFlow) {
            void invoke("cancel_github_device_flow").catch(() => {});
        }

        setDeviceFlow(null);
        setAuthError(null);
        setAuthMessage(null);
        resetForm();
        onClose();
    };

    const isFormComplete = () => {
        if (
            !githubAuthStatus?.authenticated ||
            !issueType ||
            submitting ||
            createdIssue
        ) {
            return false;
        }

        if (issueType === "bug") {
            return (
                title.trim() !== "" &&
                description.trim() !== "" &&
                steps.trim() !== ""
            );
        }

        return (
            title.trim() !== "" &&
            description.trim() !== "" &&
            categories.trim() !== ""
        );
    };

    const getIssueTitle = () => {
        const issueTitle = title.trim();

        switch (issueType) {
            case "bug":
                return `[Bug]: ${issueTitle}`;
            case "feature":
                return `[Feature Request]: ${issueTitle}`;
            case "improvement":
                return `[Improvement Request]: ${issueTitle}`;
            default:
                return "";
        }
    };

    const getIssueBody = () => {
        switch (issueType) {
            case "bug":
                return [
                    "## What Happened?",
                    description.trim(),
                    "## Steps to Reproduce",
                    steps.trim(),
                ].join("\n\n");
            case "feature":
                return [
                    "## Priority",
                    priority || "Not specified",
                    "## Categories",
                    categories.trim(),
                    "## Description of Feature",
                    description.trim(),
                ].join("\n\n");
            case "improvement":
                return [
                    "## Priority",
                    priority || "Not specified",
                    "## Categories",
                    categories.trim(),
                    "## Description of Improvement",
                    description.trim(),
                ].join("\n\n");
            default:
                return "";
        }
    };

    const getIssueLabels = (): string[] => {
        if (issueType === "bug") return ["bug"];
        if (issueType === "feature" || issueType === "improvement") {
            return ["enhancement"];
        }
        return [];
    };

    // Create the issue using the authenticated GitHub account.
    const handleSubmit = async () => {
        if (!isFormComplete()) return;

        setSubmitting(true);
        setSubmissionError(null);

        try {
            const result = await invoke<GithubIssueCreated>(
                "create_github_issue",
                {
                    title: getIssueTitle(),
                    body: getIssueBody(),
                    labels: getIssueLabels(),
                }
            );

            setCreatedIssue(result);
        } catch (error: unknown) {
            setSubmissionError(String(error));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal
            opened={opened}
            onClose={handleClose}
            title="Contact Maintenance"
            size="lg"
        >
            <Stack>
                <Paper withBorder p="md" radius="md">
                    <Stack spacing="xs">
                        <Group position="apart">
                            <Text weight={600}>GitHub Account</Text>
                            {githubAuthStatus?.authenticated && (
                                <Text size="xs" color="green" weight={600}>
                                    Connected
                                </Text>
                            )}
                        </Group>

                        {authLoading && !deviceFlow ? (
                            <Text size="sm" color="dimmed">
                                Checking GitHub account...
                            </Text>
                        ) : githubAuthStatus?.authenticated ? (
                            <>
                                <Text size="sm">Username: @{githubUsername}</Text>
                                <Button
                                    size="xs"
                                    variant="light"
                                    color="red"
                                    loading={authLoading}
                                    onClick={handleGithubLogout}
                                >
                                    Sign out
                                </Button>
                            </>
                        ) : deviceFlow ? (
                            <>
                                <Text size="sm">
                                    Complete GitHub authorisation to connect your account.
                                </Text>
                                <Paper withBorder p="md" radius="md">
                                    <Stack spacing="sm">
                                        <Text size="sm" weight={600} align="center">
                                            Your verification code
                                        </Text>
                                        <Text size="xl" weight={700} align="center">
                                            {deviceFlow.userCode}
                                        </Text>
                                        <Button
                                            fullWidth
                                            variant={codeCopied ? "filled" : "light"}
                                            color={codeCopied ? "green" : undefined}
                                            onClick={() =>
                                                void copyVerificationCode(deviceFlow.userCode)
                                            }
                                        >
                                            {codeCopied ? "Copied to Clipboard" : "Copy Code"}
                                        </Button>
                                        <Button
                                            fullWidth
                                            variant="light"
                                            onClick={() =>
                                                open(deviceFlow.verificationUri).catch((error) =>
                                                    setAuthError(String(error))
                                                )
                                            }
                                        >
                                            Open GitHub
                                        </Button>
                                        <Text size="xs" color="dimmed" align="center">
                                            Waiting for authorisation...
                                        </Text>
                                    </Stack>
                                </Paper>
                                <Button
                                    size="xs"
                                    variant="default"
                                    color="red"
                                    onClick={handleCancelSignIn}
                                >
                                    Cancel sign-in
                                </Button>
                            </>
                        ) : (
                            <>
                                <Text size="sm" color="dimmed">
                                    Sign in with GitHub to submit issues directly from DDT.
                                </Text>
                                <Button
                                    size="sm"
                                    onClick={handleGithubSignIn}
                                    loading={authLoading}
                                >
                                    Sign in with GitHub
                                </Button>
                            </>
                        )}

                        {authMessage && (
                            <Text size="xs" color="dimmed">
                                {authMessage}
                            </Text>
                        )}
                        {authError && (
                            <Text size="sm" color="red">
                                {authError}
                            </Text>
                        )}
                    </Stack>
                </Paper>

                {!previewMode ? (
                    <>
                        <Select
                            label="Issue Type"
                            placeholder="Select issue type"
                            value={issueType}
                            onChange={(value) => {
                                resetForm();
                                setIssueType(value as IssueType | null);
                            }}
                            data={[
                                { value: "bug", label: "Bug Report" },
                                { value: "improvement", label: "Improvement Request" },
                                { value: "feature", label: "Feature Request" },
                            ]}
                        />

                        {issueType === "bug" && (
                            <>
                                <Text size="sm">
                                    Thanks for taking the time to fill out this bug report!
                                </Text>
                                <TextInput
                                    label="Name of Bug"
                                    description="Bug name?"
                                    placeholder="Application Crash 1"
                                    required
                                    value={title}
                                    onChange={(event) => setTitle(event.currentTarget.value)}
                                />
                                <Textarea
                                    label="What Happened?"
                                    description="Also tell us, what did you expect to happen?"
                                    placeholder="A bug happened!"
                                    required
                                    minRows={4}
                                    value={description}
                                    onChange={(event) => setDescription(event.currentTarget.value)}
                                />
                                <Textarea
                                    label="Steps to Reproduce"
                                    description="What did you do to make this happen?"
                                    placeholder="Can you make it occur again?"
                                    required
                                    minRows={4}
                                    value={steps}
                                    onChange={(event) => setSteps(event.currentTarget.value)}
                                />
                            </>
                        )}

                        {issueType === "improvement" && (
                            <>
                                <Text size="sm">
                                    Thanks for taking the time to fill out this Improvement Request!
                                </Text>
                                <TextInput
                                    label="Short name for suggested Improvement"
                                    description="Improvement description"
                                    placeholder="Update nmap tool description"
                                    required
                                    value={title}
                                    onChange={(event) => setTitle(event.currentTarget.value)}
                                />
                                <Select
                                    label="Priority"
                                    description="Please select the priority level"
                                    placeholder="Select priority"
                                    value={priority}
                                    onChange={setPriority}
                                    data={[
                                        { value: "Urgent", label: "Urgent" },
                                        { value: "High", label: "High" },
                                        { value: "Medium", label: "Medium" },
                                        { value: "Low", label: "Low" },
                                    ]}
                                />
                                <TextInput
                                    label="Categories"
                                    description="Applicable categories for development/implementation?"
                                    placeholder="UI, UX, Enhancement, Accessibility"
                                    required
                                    value={categories}
                                    onChange={(event) => setCategories(event.currentTarget.value)}
                                />
                                <Textarea
                                    label="Description of Improvement"
                                    placeholder="Describe the improvement..."
                                    required
                                    minRows={4}
                                    value={description}
                                    onChange={(event) => setDescription(event.currentTarget.value)}
                                />
                            </>
                        )}

                        {issueType === "feature" && (
                            <>
                                <Text size="sm">
                                    Thanks for taking the time to fill out this Feature Request!
                                </Text>
                                <TextInput
                                    label="Name of Feature"
                                    description="Feature name?"
                                    placeholder="New Tool"
                                    required
                                    value={title}
                                    onChange={(event) => setTitle(event.currentTarget.value)}
                                />
                                <Select
                                    label="Priority"
                                    description="What is the priority of this feature?"
                                    placeholder="Select priority"
                                    value={priority}
                                    onChange={setPriority}
                                    data={[
                                        { value: "High", label: "High" },
                                        { value: "Medium", label: "Medium" },
                                        { value: "Low", label: "Low" },
                                    ]}
                                />
                                <TextInput
                                    label="Categories"
                                    description="Applicable categories for development/implementation?"
                                    placeholder="UI, UX, QA, Integration"
                                    required
                                    value={categories}
                                    onChange={(event) => setCategories(event.currentTarget.value)}
                                />
                                <Textarea
                                    label="Description of Feature"
                                    placeholder="Describe the feature..."
                                    required
                                    minRows={4}
                                    value={description}
                                    onChange={(event) => setDescription(event.currentTarget.value)}
                                />
                            </>
                        )}
                    </>
                ) : (
                    <Stack spacing="md">
                        <div>
                            <Text weight={700} size="xl">Issue Preview</Text>
                            <Text size="sm" color="dimmed">
                                Review how your issue will appear before submitting it to GitHub.
                            </Text>
                        </div>
                        <Paper withBorder p="md" radius="md">
                            <Text weight={700} size="lg">{getIssueTitle()}</Text>
                            <Divider my="md" />
                            <TypographyStylesProvider>
                                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                    {getIssueBody()}
                                </ReactMarkdown>
                            </TypographyStylesProvider>
                        </Paper>
                    </Stack>
                )}

                {submissionError && (
                    <Text color="red" size="sm">
                        Submission failed: {submissionError}
                    </Text>
                )}

                {createdIssue && (
                    <Paper withBorder p="md" radius="md">
                        <Stack spacing="xs">
                            <Text color="green" weight={600}>
                                Issue created successfully!
                            </Text>
                            <Text size="sm">
                                #{createdIssue.number} — {createdIssue.title}
                            </Text>
                            <Button
                                variant="light"
                                size="sm"
                                onClick={() => {
                                    void open(createdIssue.htmlUrl).catch((error) => {
                                        setSubmissionError(
                                            `Could not open GitHub issue: ${String(error)}`
                                        );
                                    });
                                }}
                            >
                                View issue on GitHub
                            </Button>
                        </Stack>
                    </Paper>
                )}

                <Group position="apart">
                    <Button
                        variant="default"
                        onClick={() => setPreviewMode(!previewMode)}
                        disabled={
                            !issueType ||
                            !!createdIssue ||
                            !githubAuthStatus?.authenticated
                        }
                    >
                        {previewMode ? "Edit" : "Preview"}
                    </Button>
                    <Group>
                        <Button variant="default" onClick={handleClose}>
                            Cancel
                        </Button>
                        <Button
                            onClick={handleSubmit}
                            loading={submitting}
                            disabled={!isFormComplete()}
                        >
                            {createdIssue ? "Submitted" : "Submit"}
                        </Button>
                    </Group>
                </Group>
            </Stack>
        </Modal>
    );
}
