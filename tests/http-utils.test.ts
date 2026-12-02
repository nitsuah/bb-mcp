import { describe, it, expect } from "vitest";
import { chunkText, writeSseEvent, isTruthy } from "../src/http-utils.js";

describe("http-utils", () => {
  describe("chunkText", () => {
    it("returns single empty string for empty input", () => {
      expect(chunkText("")).toEqual([""]);
    });

    it("returns one chunk for text shorter than size", () => {
      expect(chunkText("hello")).toEqual(["hello"]);
    });

    it("splits 1250 chars at default 600 into 600, 600, 50", () => {
      const text = "a".repeat(1250);
      const chunks = chunkText(text);
      expect(chunks).toHaveLength(3);
      expect(chunks[0].length).toBe(600);
      expect(chunks[1].length).toBe(600);
      expect(chunks[2].length).toBe(50);
    });

    it("custom size works", () => {
      const text = "abcdef";
      expect(chunkText(text, 2)).toEqual(["ab", "cd", "ef"]);
    });
  });

  describe("writeSseEvent", () => {
    it("writes event then data with JSON payload", () => {
      const writes: string[] = [];
      const res = {
        write: (s: string) => writes.push(s),
      };
      writeSseEvent(res as any, "testEvent", { foo: "bar", num: 123 });
      expect(writes).toHaveLength(2);
      expect(writes[0]).toBe("event: testEvent\n");
      expect(writes[1]).toBe('data: {"foo":"bar","num":123}\n\n');
    });
  });

  describe("isTruthy", () => {
    it("false for null and empty", () => {
      expect(isTruthy(null)).toBe(false);
      expect(isTruthy("")).toBe(false);
    });

    it("true for 1, true, yes, on in any case", () => {
      expect(isTruthy("1")).toBe(true);
      expect(isTruthy("true")).toBe(true);
      expect(isTruthy("TRUE")).toBe(true);
      expect(isTruthy("yes")).toBe(true);
      expect(isTruthy("YES")).toBe(true);
      expect(isTruthy("on")).toBe(true);
      expect(isTruthy("ON")).toBe(true);
    });

    it("false for 0, no, maybe", () => {
      expect(isTruthy("0")).toBe(false);
      expect(isTruthy("no")).toBe(false);
      expect(isTruthy("maybe")).toBe(false);
    });
  });
});