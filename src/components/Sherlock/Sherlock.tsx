import { Button, Checkbox, NumberInput, Stack, TextInput, Switch } from "@mantine/core";
import { useForm } from "@mantine/form";
import { appCacheDir } from "@tauri-apps/api/path";
import { useCallback, useEffect, useState } from "react";

import { CommandHelper } from "../../utils/CommandHelper";
import { checkAllCommandsAvailability } from "../../utils/CommandAvailability";

import ConsoleWrapper from "../ConsoleWrapper/ConsoleWrapper";
import { RenderComponent } from "../UserGuide/UserGuide";
import { SaveOutputToTextFile_v2 } from "../SaveOutputToFile/SaveOutputToTextFile";
import { LoadingOverlayAndCancelButton } from "../OverlayAndCancelButton/OverlayAndCancelButton";
import InstallationModal from "../InstallationModal/InstallationModal";

import AskChatGPT from "../AskChatGPT/AskChatGPT";
import ChatGPTOutput from "../AskChatGPT/ChatGPTOutput";

// Maximum username length for each individual username.
const MAX_USERNAME_LENGTH = 50;

// Maximum timeout allowed in seconds.
const MAX_TIMEOUT_SECONDS = 300;

// Sherlock is the required dependency for this component.
const dependencies = ["sherlock"];

/**
 * Defines the values collected from the Sherlock form.
 */
interface SherlockFormValues {
    username: string;
    site: string;
    timeout: number | undefined;
}

/**
 * The Sherlock Component.
 *
 * Provides a graphical interface for searching usernames across
 * supported social networking websites.
 *
 * @returns The Sherlock component.
 */
const Sherlock = () => {
    // --------------------------------------------------
    // Component state variables
    // --------------------------------------------------

    const [loading, setLoading] = useState(false);
    const [output, setOutput] = useState("");
    const [checkedAdvanced, setCheckedAdvanced] = useState(false);
    const [checkedVerbose, setCheckedVerbose] = useState(false);
    const [pid, setPid] = useState("");
    const [allowSave, setAllowSave] = useState(false);
    const [hasSaved, setHasSaved] = useState(false);
    const [chatGPTResponse, setChatGPTResponse] = useState("");
    const [opened, setOpened] = useState(false);
    const [loadingModal, setLoadingModal] = useState(true);

    // --------------------------------------------------
    // Component constants
    // --------------------------------------------------

    const title = "Sherlock Tool";

    const description =
        "Sherlock is a tool used for searching social networks for specified usernames.\n\n" +
        "Further information can be found at: https://www.kali.org/tools/sherlock/\n\n";

    const steps =
        "Using Sherlock:\n\n" +
        "*Note: For multiple usernames, add a space in between. E.g. 'Greg John Billy'*\n\n" +
        "Step 1: Input the username(s) you wish to search for in the Username field.\n" +
        "       Eg: socialperson38\n\n" +
        "Step 2: Click Start Searching to commence Sherlock's operation.\n\n" +
        "Step 3: View the Output block below to view the results of the tool's execution.";

    const sourceLink = "https://www.kali.org/tools/sherlock/";
    const tutorial = "https://docs.google.com/document/d/1BFzXIZHen5l-S2Yc0p_frIRI8l3UFcdoklB62XyDq_Q/edit?usp=sharing";
    const dependencies = ["sherlock"]; // Contains required dependencies

    // --------------------------------------------------
    // Form initialization and validation
    // --------------------------------------------------

    const form = useForm<SherlockFormValues>({
        initialValues: {
            username: "",
            site: "",
            timeout: 60,
        },

        validateInputOnChange: true,

        validate: {
            username: (value) => {
                const username = value.trim();

                if (!username) {
                    return "Please enter at least one username.";
                }

                if (/[\u0000-\u001F\u007F]/.test(value)) {
                    return "Username contains invalid characters.";
                }

                // Check the length of each username separately.
                const usernames = username.split(/\s+/);

                if (usernames.some((name) => name.length > MAX_USERNAME_LENGTH)) {
                    return `Each username must not exceed ${MAX_USERNAME_LENGTH} characters.`;
                }

                return null;
            },

            timeout: (value) => {
                if (value === undefined || !Number.isFinite(value) || value <= 0) {
                    return "Timeout must be a positive number.";
                }

                if (value > MAX_TIMEOUT_SECONDS) {
                    return `Timeout cannot exceed ${MAX_TIMEOUT_SECONDS} seconds.`;
                }

                return null;
            },

            site: (value) => {
                const site = value.trim();

                // Site is optional when searching all supported websites.
                if (!site) {
                    return null;
                }

                if (site.length > 100) {
                    return "Site name cannot exceed 100 characters.";
                }

                if (site.startsWith("-") || /[\u0000-\u001F\u007F]/.test(site)) {
                    return "Please enter a valid site name.";
                }

                return null;
            },
        },
    });

    // --------------------------------------------------
    // Dependency availability check
    // --------------------------------------------------

    useEffect(() => {
        let active = true;

        const checkDependency = async () => {
            try {
                const isAvailable = await checkAllCommandsAvailability(dependencies);

                if (active) {
                    setOpened(!isAvailable);
                }
            } catch (error) {
                console.error("Failed to check Sherlock dependency:", error);

                if (active) {
                    setOpened(true);
                    setOutput("Unable to verify Sherlock installation. Please check your installation.");
                }
            } finally {
                if (active) {
                    setLoadingModal(false);
                }
            }
        };

        void checkDependency();

        return () => {
            active = false;
        };
    }, []);

    // --------------------------------------------------
    // Process output handling
    // --------------------------------------------------

    /**
     * Receives output from the Sherlock child process
     * and appends it to the existing console output.
     *
     * @param data - Data received from the child process.
     */
    const handleProcessData = useCallback((data: string) => {
        setOutput((prevOutput) => prevOutput + "\n" + data);
    }, []);

    /**
     * Handles Sherlock process termination.
     *
     * @param code - Process exit code.
     * @param signal - Process termination signal.
     */
    const handleProcessTermination = useCallback(
        ({ code, signal }: { code: number | null; signal: number | null }) => {
            if (code === 0) {
                handleProcessData("\nProcess completed successfully.");
            } else if (signal === 15) {
                handleProcessData("\nProcess was manually terminated.");
            } else {
                handleProcessData(
                    `\nProcess terminated with exit code: ${code ?? "unknown"} and signal code: ${signal ?? "none"}`,
                );
            }

            setPid("");
            setLoading(false);
            setAllowSave(true);
            setHasSaved(false);
        },
        [handleProcessData],
    );

    // --------------------------------------------------
    // Output saving
    // --------------------------------------------------

    /**
     * Called after the output has been successfully saved.
     */
    const handleSaveComplete = () => {
        setHasSaved(true);
        setAllowSave(false);
    };

    // --------------------------------------------------
    // Sherlock execution
    // --------------------------------------------------

    /**
     * Handles form submission and starts Sherlock.
     *
     * Form validation is performed automatically by form.onSubmit().
     *
     * @param values - Validated Sherlock form values.
     */
    const onSubmit = async (values: SherlockFormValues) => {
        setOutput("");
        setAllowSave(false);
        setHasSaved(false);
        setPid("");
        setLoading(true);

        try {
            // Check Sherlock again before execution.
            const isAvailable = await checkAllCommandsAvailability(dependencies);

            if (!isAvailable) {
                setOutput(
                    "Sherlock is not installed. Please install it using the installation prompt before continuing.",
                );

                setOpened(true);
                setLoading(false);
                return;
            }
        } catch (error) {
            setOutput(
                `Unable to verify Sherlock installation: ${error instanceof Error ? error.message : String(error)}`,
            );

            setOpened(true);
            setLoading(false);
            return;
        }

        try {
            const username = values.username.trim();
            const usernames = username.split(/\s+/);
            const site = values.site.trim();
            const timeout = values.timeout;

            // Validate the timeout before execution.
            if (
                checkedAdvanced &&
                (timeout === undefined || !Number.isFinite(timeout) || timeout <= 0 || timeout > MAX_TIMEOUT_SECONDS)
            ) {
                throw new Error(
                    `Please enter a valid timeout greater than 0 and no more than ${MAX_TIMEOUT_SECONDS} seconds.`,
                );
            }

            // Check each username before execution.
            if (!username) {
                throw new Error("Please enter at least one username.");
            }

            if (usernames.some((name) => name.length > MAX_USERNAME_LENGTH)) {
                throw new Error(`Each username must not exceed ${MAX_USERNAME_LENGTH} characters.`);
            }

            const outputDirectory = await appCacheDir();

            // Build Sherlock command-line arguments.
            const args: string[] = ["--local", "--folderoutput", outputDirectory];

            // Add advanced options only when Advanced Mode is enabled.
            if (checkedAdvanced) {
                if (checkedVerbose) {
                    args.push("--verbose");
                }

                if (site) {
                    args.push("--site", site);
                }

                args.push("--timeout", String(timeout));
            }

            // Pass usernames as separate positional arguments.
            args.push("--", ...usernames);

            const result = await CommandHelper.runCommandGetPidAndOutput(
                "sherlock",
                args,
                handleProcessData,
                handleProcessTermination,
            );

            setPid(result.pid);
            setOutput(result.output);
        } catch (error: unknown) {
            setOutput(`Unable to start Sherlock: ${error instanceof Error ? error.message : String(error)}`);

            setPid("");
            setLoading(false);
        }
    };

    // --------------------------------------------------
    // Clear output
    // --------------------------------------------------

    /**
     * Clears the console output and resets the saving states.
     */
    const clearOutput = useCallback(() => {
        setOutput("");
        setHasSaved(false);
        setAllowSave(false);
    }, []);

    // --------------------------------------------------
    // Component rendering
    // --------------------------------------------------

    return (
        <RenderComponent
            title={title}
            description={description}
            steps={steps}
            tutorial={tutorial}
            sourceLink={sourceLink}
        >
            {!loadingModal && (
                <InstallationModal
                    isOpen={opened}
                    setOpened={setOpened}
                    feature_description={description}
                    dependencies={dependencies}
                />
            )}

            <form onSubmit={form.onSubmit(onSubmit)}>
                <Stack>
                    {LoadingOverlayAndCancelButton(loading, pid)}

                    <TextInput
                        label="Username"
                        placeholder="For multiple usernames, leave space between each."
                        required
                        {...form.getInputProps("username")}
                    />

                    <Switch
                        size="md"
                        label="Advanced Mode"
                        checked={checkedAdvanced}
                        onChange={(event) => {
                            const enabled = event.currentTarget.checked;

                            setCheckedAdvanced(enabled);

                            // Reset advanced settings when Advanced Mode is disabled.
                            if (!enabled) {
                                form.setFieldValue("site", "");
                                form.setFieldValue("timeout", 60);
                                setCheckedVerbose(false);

                                form.clearFieldError("site");
                                form.clearFieldError("timeout");
                            }
                        }}
                    />

                    {checkedAdvanced && (
                        <>
                            <NumberInput
                                label="Timeout (seconds)"
                                placeholder="Default is 60 seconds."
                                defaultValue={60}
                                step={1}
                                precision={2}
                                onChange={(value) => form.setFieldValue("timeout", value)}
                                onBlur={() => form.validateField("timeout")}
                                error={form.errors.timeout}
                                required
                            />

                            <TextInput
                                label="Site"
                                placeholder="Enter a Sherlock site name, e.g. GitHub or Instagram."
                                {...form.getInputProps("site")}
                            />

                            <Checkbox
                                label="Display detailed information about the search process."
                                checked={checkedVerbose}
                                onChange={(event) => setCheckedVerbose(event.currentTarget.checked)}
                            />
                        </>
                    )}

                    <Button type="submit" disabled={loading || loadingModal}>
                        Start Searching!
                    </Button>

                    {SaveOutputToTextFile_v2(output, allowSave, hasSaved, handleSaveComplete)}

                    <ConsoleWrapper output={output} clearOutputCallback={clearOutput} />

                    <AskChatGPT toolName={title} output={output} setChatGPTResponse={setChatGPTResponse} />

                    {chatGPTResponse && (
                        <div style={{ marginTop: "20px" }}>
                            <h3>ChatGPT Response:</h3>
                            <ChatGPTOutput output={chatGPTResponse} />
                        </div>
                    )}
                </Stack>
            </form>
        </RenderComponent>
    );
};

export default Sherlock;
