import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { App } from "./App";

describe("App", () => {
  it("renders the service name imported from @library/shared", () => {
    render(<App />);
    expect(
      screen.getByRole("heading", { level: 1 }),
    ).toHaveTextContent("ai-native-library");
  });
});
