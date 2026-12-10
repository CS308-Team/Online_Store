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
const products = Array.from({ length: 10 }, (_, i) => ({
  id: i + 1, name: `Record ${i + 1}`, category: "Vinyl", price: 100 + i, quantity_in_stock: i === 9 ? 0 : 5,
}));
// categoryReply: GET /categories · shelf(url): GET /products...
const mockApi = (categoryReply = json(200, categories), shelf = () => json(200, products.slice(2, 10))) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    String(url).includes("/products") ? shelf(String(url)) : categoryReply);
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
    expect(fetchMock.mock.calls.some(([u]) => String(u) === "/api/categories")).toBe(true);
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
    let calls = 0;
    mockApi(undefined);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).includes("/products") ? json(200, []) : (calls++ === 0 ? json(500, null) : json(200, categories)));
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

const shelf = () => screen.getByRole("region", { name: "On the shelf this week" });

describe("On the shelf this week (SHOP-192)", () => {
  it("shows the spinning record while loading", () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    renderHome();
    expect(within(shelf()).getByText("Loading this week’s records…")).toBeTruthy();
  });

  it("asks for the 8 newest products and shows them newest first", async () => {
    const fetchMock = mockApi();
    renderHome();
    await within(shelf()).findByText("Record 10");
    expect(fetchMock.mock.calls.some(([u]) => String(u) === "/api/products?sort=newest&limit=8")).toBe(true);
    const titles = within(shelf()).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(["Record 10", "Record 9", "Record 8", "Record 7", "Record 6", "Record 5", "Record 4", "Record 3"]);
  });

  it("picks the newest itself while the backend does not know sort=newest", async () => {
    const fetchMock = mockApi(undefined, (url) =>
      url.includes("sort=newest") ? json(400, { detail: "Invalid sort option" }) : json(200, products));
    renderHome();
    await within(shelf()).findByText("Record 10");
    expect(fetchMock.mock.calls.some(([u]) => String(u) === "/api/products")).toBe(true);
    expect(within(shelf()).getAllByRole("link")).toHaveLength(8);
    expect(within(shelf()).queryByText("Record 2")).toBeNull();
  });

  it("uses RecordArt and marks products that are out of stock", async () => {
    mockApi();
    const { container } = renderHome();
    await within(shelf()).findByText("Record 10");
    expect(container.querySelectorAll(".product-grid .record-art")).toHaveLength(8);
    const card = within(shelf()).getByText("Record 10").closest("a");
    expect(card.textContent).toContain("Out of stock");
    expect(card.getAttribute("href")).toBe("/products/10");
  });

  it("offers to try again when loading fails", async () => {
    let calls = 0;
    mockApi(undefined, () => (calls++ === 0 ? json(500, null) : json(200, products)));
    renderHome();
    fireEvent.click(await within(shelf()).findByRole("button", { name: "Try again" }));
    expect(await within(shelf()).findByText("Record 10")).toBeTruthy();
  });

  it("says when the shelf is empty", async () => {
    mockApi(undefined, () => json(200, []));
    renderHome();
    expect(await within(shelf()).findByText("New records arrive soon.")).toBeTruthy();
  });
});
