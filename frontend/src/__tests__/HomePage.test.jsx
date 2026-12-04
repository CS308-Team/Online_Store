import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import HomePage from "../pages/HomePage";
import { STORE_CATEGORIES } from "../utils/categories";

afterEach(cleanup);

const renderHome = () => render(<MemoryRouter><HomePage /></MemoryRouter>);

describe("HomePage", () => {
  it("shows the hero with links into the catalog", () => {
    renderHome();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("records");
    expect(screen.getByRole("link", { name: "Shop vinyl" }).getAttribute("href")).toBe("/category/Vinyl");
    expect(screen.getByRole("link", { name: "See turntables" }).getAttribute("href")).toBe("/category/Turntables");
  });

  it("hides the turntable drawing from screen readers", () => {
    const { container } = renderHome();
    expect(container.querySelector(".tt").getAttribute("aria-hidden")).toBe("true");
  });

  it("lists the five store categories, each opening its category page", () => {
    renderHome();
    const strip = screen.getByRole("region", { name: "Shop by category" });
    const links = within(strip).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(
      STORE_CATEGORIES.map((name) => `/category/${encodeURIComponent(name)}`)
    );
    expect(STORE_CATEGORIES).toEqual(["Vinyl", "Turntables", "Cassettes", "CDs", "Instruments"]);
  });

  it("has the On the shelf this week section", () => {
    renderHome();
    expect(screen.getByRole("heading", { name: "On the shelf this week" })).toBeTruthy();
  });
});
