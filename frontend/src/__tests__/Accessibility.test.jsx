import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { AuthProvider } from "../auth/AuthContext";
import { CartProvider } from "../cart/CartContext";
import ConfirmDialog from "../components/ConfirmDialog";
import HeaderCount from "../components/HeaderCount";
import StarRating from "../components/StarRating";
import { WishlistProvider } from "../wishlist/WishlistContext";

// SHOP-348: keyboard use, focus and what screen readers hear

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Delete</button>
      <button type="button">Somewhere else</button>
      {open && <ConfirmDialog title="Delete it?" message="This can't be undone." confirmLabel="Delete"
                              onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)} />}
    </>
  );
}

describe("ConfirmDialog keyboard use", () => {
  it("is described by its message and starts on the confirm button", () => {
    render(<DialogHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete it?" });
    expect(dialog.getAttribute("aria-describedby")).toBe("dialog-message");
    expect(document.getElementById("dialog-message").textContent).toBe("This can't be undone.");
    expect(document.activeElement.textContent).toBe("Delete");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("keeps Tab and Shift+Tab inside the dialog", () => {
    render(<DialogHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const [cancel, confirm] = screen.getByRole("dialog").querySelectorAll("button");
    expect(document.activeElement).toBe(confirm);
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);
  });

  it("gives the focus back to the button that opened it", () => {
    render(<DialogHarness />);
    const opener = screen.getByRole("button", { name: "Delete" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

describe("Header counts read as a phrase", () => {
  it("reads the number with its words but shows only the number", () => {
    render(<a href="/wishlist">Wish list<HeaderCount count={2} one="product" many="products" /></a>);
    const link = screen.getByRole("link", { name: "Wish list, 2 products" });
    expect(link.querySelector(".header-cart-count").textContent).toBe("2");
    expect(link.querySelector(".header-cart-count").getAttribute("aria-hidden")).toBe("true");
  });
  it("uses the singular for one and reads empty when there is nothing", () => {
    const { rerender } = render(<a href="/cart">Cart<HeaderCount count={1} one="item" many="items" empty="empty" /></a>);
    expect(screen.getByRole("link", { name: "Cart, 1 item" })).toBeTruthy();
    rerender(<a href="/cart">Cart<HeaderCount count={0} one="item" many="items" empty="empty" /></a>);
    expect(screen.getByRole("link", { name: "Cart, empty" })).toBeTruthy();
    expect(document.querySelector(".header-cart-count")).toBeNull();
  });
});

describe("Star rating", () => {
  it("is an image with a label, so the label is allowed and read, and keeps the count readable", () => {
    render(<StarRating value={4.5} count={12} />);
    const stars = screen.getByRole("img", { name: "Rated 4.5 out of 5" });
    expect(stars.parentElement.textContent).toContain("(12)");
    expect(stars.contains(screen.getByText("(12)"))).toBe(false);
  });
});

describe("Skip link", () => {
  it("is the first thing on the page and jumps to the main content", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => [] });
    render(
      <MemoryRouter>
        <AuthProvider><CartProvider><WishlistProvider><App /></WishlistProvider></CartProvider></AuthProvider>
      </MemoryRouter>
    );
    const first = document.body.querySelector("a, button, input, select, textarea");
    expect(first.textContent).toBe("Skip to content");
    expect(first.getAttribute("href")).toBe("#main");
    const main = document.getElementById("main");
    expect(main.tagName).toBe("MAIN");
    expect(main.getAttribute("tabindex")).toBe("-1");
  });
});
