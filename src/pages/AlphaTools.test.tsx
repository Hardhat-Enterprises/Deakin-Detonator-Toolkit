import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROUTES } from "../components/RouteWrapper";
import { Command } from "@tauri-apps/plugin-shell";

/**
 * List of the 32 alpha tools and their registered routes.
 * These routes are used to test that each tool page loads correctly.
 */
const ALPHA_TOOLS = [
    { name: "Arjun", path: "/tools/Arjuntool" },
    { name: "Arpaname", path: "/tools/Arpaname" },
    { name: "ArpFingerprint", path: "/tools/ARPFingerprint" },
    { name: "Arping", path: "/tools/Arping" },
    { name: "ArpScan", path: "/tools/arpscan" },
    { name: "ArpSpoof", path: "/tools/ARPSpoofing" },
    { name: "BED", path: "/tools/bed" },
    { name: "Cewl", path: "/tools/Cewl" },
    { name: "Crunch", path: "/tools/Crunch" },
    { name: "Dig", path: "/tools/dig" },
    { name: "Dmitry", path: "/tools/dmitry" },
    { name: "DNSenum", path: "/tools/dnsenum" },
    { name: "Exif", path: "/tools/Exif" },
    { name: "EyeWitness", path: "/tools/eyewitness" },
    { name: "FFuf", path: "/tools/Ffuf" },
    { name: "Foremost", path: "/tools/foremost" },
    { name: "Fping", path: "/tools/fping" },
    { name: "FTPConnect", path: "/tools/FTPconnect" },
    { name: "Gitleaks", path: "/tools/gitleaks" },
    { name: "Hydra", path: "/tools/Hydra" },
    { name: "Masscan", path: "/tools/Masscan" },
    { name: "MsfVenom", path: "/tools/msfvenom" },
    { name: "Netcat", path: "/tools/Netcat" },
    { name: "Nikto", path: "/tools/Nikto" },
    { name: "Nmap", path: "/tools/nmap" },
    { name: "NSLookup", path: "/tools/nslookuptool" },
    { name: "Nuclei", path: "/tools/nuclei" },
    { name: "RainbowCrack", path: "/tools/Rainbowcrack" },
    { name: "Sherlock", path: "/tools/Sherlock" },
    { name: "Sqlmap", path: "/tools/SQLmap" },
    { name: "Sublist3r", path: "/tools/Sublist3r" },
    { name: "TheHarvester", path: "/tools/theharvester" },
];

/**
 * Mocks the shared command availabilitities used by most components
 * so that checks so the tests do not depend
 * on which tools are installed on the host system.
 */
vi.mock("../utils/CommandAvailability", () => ({
    checkAllCommandsAvailability: vi.fn().mockResolvedValue(true),
    checkCommandAvailability: vi.fn().mockResolvedValue(true),
}));

/**
 * Mock the shared command helper to prevent the tests from
 * running real system commands. Instead, commands return predictable
 * placeholder results.
 */
vi.mock("../utils/CommandHelper", () => ({
    CommandHelper: {
        runCommand: vi.fn().mockResolvedValue(""),
        getCommandHandle: vi.fn().mockResolvedValue({}),
        runCommandGetPidAndOutput: vi.fn().mockResolvedValue({
            pid: "test",
            output: "",
        }),
        runCommandWithPkexec: vi.fn().mockResolvedValue({
            pid: "test",
            output: "",
        }),
        checkAllCommandsAvailability: vi.fn().mockResolvedValue(true),
    },
}));

/**
 * Arpaname uses its own process functions instead of the shared
 * command helper. These mocks prevent it from accessing Tauri
 * or starting real processes during the tests.
 */
vi.mock("../components/Arpaname/arpanameProcess", () => {
    class MockArpanameProcessError extends Error {
        kind: "spawn" | "runtime" | "timeout" | "cancel" | "disposed";

        constructor(kind: "spawn" | "runtime" | "timeout" | "cancel" | "disposed", message: string) {
            super(message);
            this.name = "ArpanameProcessError";
            this.kind = kind;
        }
    }

    return {
        ARPANAME_PACKAGE: "bind9",
        ArpanameProcessError: MockArpanameProcessError,
        checkArpanameAvailability: vi.fn().mockResolvedValue(true),
        startArpanameLookup: vi.fn(() => {
            throw new Error("Unexpected Arpaname lookup during smoke test");
        }),
        startBind9Installation: vi.fn(() => {
            throw new Error("Unexpected Arpaname installation during smoke test");
        }),
    };
});

/**
 * FTPConnect uses Tauri's shell command directly to check for
 * required dependencies. This mock allows the expected check
 * while blocking any other system commands.
 */
vi.spyOn(Command, "create").mockImplementation((program, args) => {
    if (program === "bash" && Array.isArray(args) && args[0] === "-c" && args[1] === "command -v xdg-open") {
        return {
            execute: vi.fn().mockResolvedValue({
                code: 0,
                stdout: "/usr/bin/xdg-open",
                stderr: "",
            }),
        } as unknown as ReturnType<typeof Command.create>;
    }

    throw new Error(`Unexpected Tauri command during smoke test: ${program}`);
});

/**
 * Match each alpha tool to its component in the application's
 * route list. The test will fail immediately if a route is missing.
 */
const alphaToolRoutes = ALPHA_TOOLS.map((tool) => {
    const route = ROUTES.find((registeredRoute) => registeredRoute.path === tool.path);

    if (!route) {
        throw new Error(`Missing route for ${tool.name}: ${tool.path}`);
    }

    return {
        ...tool,
        element: route.element,
    };
});

/**
 * Clean up the rendered components after each test so that
 * one test does not affect another.
 */
afterEach(() => {
    cleanup();
});

/**
 * Run smoke tests for all 32 alpha tools.
 * Each test checks that the tool's route loads and displays
 * at least one heading with visible text.
 */
describe("Alpha tool page smoke tests", () => {
    it("contains exactly 32 alpha tools", () => {
        expect(ALPHA_TOOLS).toHaveLength(32);
    });

    it.each(alphaToolRoutes)("$name renders successfully", async ({ path, element }) => {
        await act(async () => {
            render(
                <MemoryRouter initialEntries={[path]}>
                    <Routes>
                        <Route path={path} element={element} />
                    </Routes>
                </MemoryRouter>,
            );
        });

        const headings = screen.getAllByRole("heading");

        expect(headings.length).toBeGreaterThan(0);
        expect(headings[0]).toHaveTextContent(/\S/);
    });
});
