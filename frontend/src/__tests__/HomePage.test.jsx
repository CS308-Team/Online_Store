import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import HomePage from "../pages/HomePage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const categories = [
  { id: 1, name: "Vinyl" }, { id: 2, name: "Turntables" }, { id: 3, name: "Cassettes" },
  { id: 4, name: "CDs" }, { id: 5, name: "Instruments" }, { id: 6, name: "Hi-Fi & Speakers" },
];
const mockApi = (reply = json(200, categories)) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply);
const renderHome = () => render(<MemoryRouter><HomePage /></MemoryRouter>);
const strip = () => screen.getByRole("region", { name: "Shop by category" });

describe("HomePage", () => {
  it("shows the hero with links into the catalog", () => {
    mockApi();
    renderHome();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("records");
    expect(screen.getByRole("link", { name: "Shop vinyl" }).getAttribute("href")).toBe("/category/Vinyl");
    expect(screen.getByRole("link", { name: "See turntables" }).getAttribute("href")).toBe("/category/Turntables");
  });

  it("hides the turntable drawing from screen readers", () => {
    mockApi();
    const { container } = renderHome();
    expect(container.querySelector(".tt").getAttribute("aria-hidden")).toBe("true");
  });

  it("has the On the shelf this week section", () => {
    mockApi();
    renderHome();
    expect(screen.getByRole("heading", { name: "On the shelf this week" })).toBeTruthy();
  });
});

describe("Home category strip (SHOP-191)", () => {
  it("shows the spinning record while the categories load", () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    renderHome();
    expect(within(strip()).getByText("Loading categories…")).toBeTruthy();
  });

  it("lists the categories from GET /categories, each opening its catalog page", async () => {
    const fetchMock = mockApi();
    renderHome();
    await within(strip()).findByText("Vinyl");
    const links = within(strip()).getAllByRole("link");
    expect(links.map((a) => a.textContent.replace("Browse", ""))).toEqual(categories.map((c) => c.name));
    expect(links[5].getAttribute("href")).toBe("/category/Hi-Fi%20%26%20Speakers");
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/categories");
  });

  it("cycles the five tile colors", async () => {
    mockApi();
    renderHome();
    await within(strip()).findByText("Vinyl");
    const tiles = within(strip()).getAllByRole("link");
    expect(tiles[0].className).toContain("category-tile-0");
    expect(tiles[5].className).toContain("category-tile-0");
  });

  it("offers to try again when the categories cannot be loaded", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(500, null))
      .mockResolvedValueOnce(json(200, categories));
    renderHome();
    fireEvent.click(await within(strip()).findByRole("button", { name: "Try again" }));
    expect(await within(strip()).findByText("Vinyl")).toBeTruthy();
  });

  it("says when there are no categories", async () => {
    mockApi(json(200, []));
    renderHome();
    expect(await within(strip()).findByText("No categories yet.")).toBeTruthy();
  });
});
