import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import ManagerLayout from "../components/ManagerLayout";

afterEach(cleanup);

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route element={<ManagerLayout />}>
        <Route path="/product-manager" element={<p>overview page</p>} />
        <Route path="/product-manager/deliveries" element={<p>deliveries page</p>} />
        <Route path="/product-manager/reviews" element={<p>comments page</p>} />
      </Route>
    </Routes>
  </MemoryRouter>
);

const link = (name) => screen.getByRole("link", { name });

describe("ManagerLayout", () => {
  it("shows the sidebar next to the page", () => {
    renderAt("/product-manager/deliveries");
    expect(screen.getByRole("navigation", { name: "Manager panel" })).toBeTruthy();
    expect(screen.getByText("deliveries page")).toBeTruthy();
  });
  it("links to every manager page", () => {
    renderAt("/product-manager");
    expect(link("Overview").getAttribute("href")).toBe("/product-manager");
    expect(link("Deliveries").getAttribute("href")).toBe("/product-manager/deliveries");
    expect(link("Comments").getAttribute("href")).toBe("/product-manager/reviews");
    expect(link("Products").getAttribute("href")).toBe("/product-manager/products");
  });
  it("marks only the current page as active", () => {
    renderAt("/product-manager/deliveries");
    expect(link("Deliveries").classList.contains("active")).toBe(true);
    expect(link("Overview").classList.contains("active")).toBe(false);
    expect(link("Comments").classList.contains("active")).toBe(false);
  });
  it("marks overview active only on the overview page", () => {
    renderAt("/product-manager");
    expect(link("Overview").getAttribute("aria-current")).toBe("page");
    expect(link("Deliveries").getAttribute("aria-current")).toBeNull();
  });
});
