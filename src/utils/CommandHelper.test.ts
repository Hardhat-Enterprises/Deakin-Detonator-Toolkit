import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandHelper } from "./CommandHelper";

const mock = vi.hoisted(() => ({
    spawn: vi.fn(),
    on: vi.fn(),
    stdoutOn: vi.fn(),
    stderrOn: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-shell", () => ({
    Command: class {
        stdout = { on: mock.stdoutOn };
        stderr = { on: mock.stderrOn };
        on = mock.on;
        spawn = mock.spawn;
    },
}));

function emit(registration: typeof mock.on, event: string, value: unknown) {
    for (const [registeredEvent, listener] of registration.mock.calls) {
        if (registeredEvent === event) {
            listener(value);
        }
    }
}

describe("CommandHelper process lifecycle (Issue #1923)", () => {
    beforeEach(() => {
        mock.spawn.mockReset();
        mock.on.mockReset();
        mock.stdoutOn.mockReset();
        mock.stderrOn.mockReset();

        mock.spawn.mockResolvedValue({ pid: 12345 });
    });

    it("handles process termination during initialisation", async () => {
        const onData = vi.fn();
        const onTermination = vi.fn();

        mock.spawn.mockImplementation(async () => {
            emit(mock.on, "close", { code: 1, signal: 0 });
            return { pid: 12345 };
        });

        await CommandHelper.runCommandGetPidAndOutput("mock-command", [], onData, onTermination);

        expect(onTermination).toHaveBeenCalledTimes(1);
        expect(onTermination).toHaveBeenCalledWith({
            code: 1,
            signal: 0,
        });
    });

    it("handles normal process termination", async () => {
        const onTermination = vi.fn();

        const result = await CommandHelper.runCommandGetPidAndOutput("mock-command", [], vi.fn(), onTermination);

        expect(result.pid).toBe("12345");
        expect(onTermination).not.toHaveBeenCalled();

        emit(mock.on, "close", { code: 0, signal: 0 });

        expect(onTermination).toHaveBeenCalledTimes(1);
        expect(onTermination).toHaveBeenCalledWith({
            code: 0,
            signal: 0,
        });
    });

    it("reports non-zero exit codes after initialisation", async () => {
        const onTermination = vi.fn();

        await CommandHelper.runCommandGetPidAndOutput("mock-command", [], vi.fn(), onTermination);

        emit(mock.on, "close", { code: 1, signal: 0 });

        expect(onTermination).toHaveBeenCalledTimes(1);
        expect(onTermination).toHaveBeenCalledWith({
            code: 1,
            signal: 0,
        });
    });

    it("rejects when process initialisation fails", async () => {
        const onTermination = vi.fn();

        mock.spawn.mockRejectedValue(new Error("Process initialisation failed"));

        await expect(
            CommandHelper.runCommandGetPidAndOutput("mock-command", [], vi.fn(), onTermination),
        ).rejects.toThrow("Process initialisation failed");

        expect(onTermination).not.toHaveBeenCalled();
    });

    it("captures standard output and error output", async () => {
        const onData = vi.fn();
        const onTermination = vi.fn();

        mock.spawn.mockImplementation(async () => {
            emit(mock.stdoutOn, "data", "Example output");
            emit(mock.stderrOn, "data", "Example error");
            return { pid: 12345 };
        });

        const result = await CommandHelper.runCommandGetPidAndOutput("mock-command", [], onData, onTermination);

        expect(onData).toHaveBeenCalledWith("Example output");
        expect(onData).toHaveBeenCalledWith("Example error");
        expect(result.output).toContain("Example output");
        expect(result.output).toContain("Example error");

        emit(mock.on, "close", { code: 1, signal: 0 });

        expect(onTermination).toHaveBeenCalledTimes(1);
    });
});
