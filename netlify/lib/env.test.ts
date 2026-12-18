import { afterEach, describe, expect, it } from "vitest";
import {
  EnvironmentConfigurationError,
  requireEnvironment,
} from "./env.js";

describe("Netlify server environment", () => {
  afterEach(() => {
    delete process.env.TEST_PAYMENT_SETTING;
  });

  it("returns trimmed required settings", () => {
    process.env.TEST_PAYMENT_SETTING = "  configured  ";
    expect(requireEnvironment("TEST_PAYMENT_SETTING")).toBe("configured");
  });

  it("identifies the missing setting without exposing secret values", () => {
    expect(() => requireEnvironment("TEST_PAYMENT_SETTING")).toThrowError(
      expect.objectContaining<Partial<EnvironmentConfigurationError>>({
        name: "EnvironmentConfigurationError",
        variableName: "TEST_PAYMENT_SETTING",
      }),
    );
  });
});
