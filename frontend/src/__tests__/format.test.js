import { describe, it, expect } from "vitest";
import { formatPrice } from "../utils/format";

describe("formatPrice", () => {
  it("shows whole amounts without decimals", () => {
    expect(formatPrice(1250)).toBe("₺1,250");
    expect(formatPrice("34.00")).toBe("₺34");
  });
  it("always shows two decimals when there are cents", () => {
    expect(formatPrice("1250.50")).toBe("₺1,250.50");
    expect(formatPrice(249.99)).toBe("₺249.99");
    expect(formatPrice(0.1 + 0.2)).toBe("₺0.30");
  });
});
