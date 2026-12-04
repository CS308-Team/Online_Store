import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ApiError } from "../api/client";
import { AuthContext } from "../auth/context";
import ManagerLayout from "../components/ManagerLayout";
import CategoryManagerPage from "../pages/CategoryManagerPage";
import { categoryErrorMessage, validateCategoryName } from "../utils/categories";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const categories = [{ id: 2, name: "Turntables" }, { id: 1, name: "Vinyl" }, { id: 3, name: "Cassettes" }];

// replies: { "POST /categories": response, "PATCH /categories/1": response, ... }
function mockApi(replies = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const key = `${options.method ?? "GET"} ${String(url).replace("/api", "")}`;
    if (key in replies) return replies[key];
    if (key === "GET /categories") return json(200, categories);
    return json(404, { detail: "Not Found" });
  });
}
const calls = (fetchMock, method) => fetchMock.mock.calls.filter(([, o]) => (o?.method ?? "GET") === method);

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "t0k", role: "Product Manager" }, isLoggedIn: true }}>
    <MemoryRouter initialEntries={["/product-manager/categories"]}>
      <Routes>
        <Route element={<ManagerLayout />}>
          <Route path="/product-manager/categories" element={<CategoryManagerPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);
const rowOf = (name) => screen.getByText(name, { selector: "td" }).closest("tr");

describe("validateCategoryName", () => {
  it("needs a name of at most 100 characters", () => {
    expect(validateCategoryName("  ", categories)).toBe("Enter a category name.");
    expect(validateCategoryName("x".repeat(101), categories)).toBe("Category name can be at most 100 characters.");
    expect(validateCategoryName("CDs", categories)).toBe("");
  });
  it("rejects a name another category uses, case ignored", () => {
    expect(validateCategoryName(" vinyl ", categories)).toBe("There is already a category with this name.");
    expect(validateCategoryName("Vinyl", categories, 1)).toBe("");
  });
});

describe("categoryErrorMessage", () => {
  it("explains a category that still has products", () => {
    expect(categoryErrorMessage(new ApiError(409, "Category has products"), "delete")).toContain("still has products");
  });
  it("explains a taken name", () => {
    expect(categoryErrorMessage(new ApiError(409, "exists"), "add")).toBe("There is already a category with this name.");
  });
  it("explains a missing endpoint", () => {
    expect(categoryErrorMessage(new ApiError(405, "Method Not Allowed"), "add")).toContain("not available yet");
    expect(categoryErrorMessage(new ApiError(404, "Not Found"), "delete")).toContain("not available yet");
  });
  it("tells a real not found apart", () => {
    expect(categoryErrorMessage(new ApiError(404, "Category not found"), "rename")).toContain("no longer exists");
  });
});

describe("CategoryManagerPage", () => {
  it("lists the categories by name and is linked from the sidebar", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Cassettes", { selector: "td" });
    const names = screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[1].textContent);
    expect(names).toEqual(["Cassettes", "Turntables", "Vinyl"]);
    expect(screen.getByRole("status").textContent).toBe("3 categories");
    expect(screen.getByRole("link", { name: "Categories" }).getAttribute("aria-current")).toBe("page");
  });

  it("adds a category", async () => {
    const fetchMock = mockApi({ "POST /categories": json(201, { id: 4, name: "CDs" }) });
    renderPage();
    await screen.findByText("Vinyl", { selector: "td" });
    fireEvent.change(screen.getByLabelText("New category"), { target: { value: "  CDs " } });
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));

    expect(await screen.findByText("CDs", { selector: "td" })).toBeTruthy();
    expect(screen.getByText("“CDs” was added.")).toBeTruthy();
    const [[, options]] = calls(fetchMock, "POST");
    expect(JSON.parse(options.body)).toEqual({ name: "CDs" });
    expect(options.headers.Authorization).toBe("Bearer t0k");
    expect(screen.getByLabelText("New category").value).toBe("");
  });

  it("checks the new name before sending it", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Vinyl", { selector: "td" });
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    expect(screen.getByText("Enter a category name.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("New category"), { target: { value: "VINYL" } });
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    expect(screen.getByText("There is already a category with this name.")).toBeTruthy();
    expect(calls(fetchMock, "POST")).toHaveLength(0);
  });

  it("renames a category", async () => {
    const fetchMock = mockApi({ "PATCH /categories/3": json(200, { id: 3, name: "Tapes" }) });
    renderPage();
    await screen.findByText("Cassettes", { selector: "td" });
    fireEvent.click(screen.getByRole("button", { name: "Rename Cassettes" }));
    fireEvent.change(screen.getByLabelText("New name for Cassettes"), { target: { value: "Tapes" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Tapes", { selector: "td" })).toBeTruthy();
    expect(JSON.parse(calls(fetchMock, "PATCH")[0][1].body)).toEqual({ name: "Tapes" });
  });

  it("cancels a rename with Escape", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Cassettes", { selector: "td" });
    fireEvent.click(screen.getByRole("button", { name: "Rename Cassettes" }));
    fireEvent.keyDown(screen.getByLabelText("New name for Cassettes"), { key: "Escape" });
    expect(screen.getByText("Cassettes", { selector: "td" })).toBeTruthy();
    expect(calls(fetchMock, "PATCH")).toHaveLength(0);
  });

  it("asks before deleting and removes the category", async () => {
    const fetchMock = mockApi({ "DELETE /categories/3": { ok: true, status: 204, json: async () => { throw new Error("no body"); } } });
    renderPage();
    await screen.findByText("Cassettes", { selector: "td" });
    fireEvent.click(screen.getByRole("button", { name: "Delete Cassettes" }));
    expect(screen.getByRole("dialog").textContent).toContain("Delete “Cassettes”?");
    expect(calls(fetchMock, "DELETE")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Delete category" }));
    await waitFor(() => expect(screen.queryByText("Cassettes", { selector: "td" })).toBeNull());
    expect(screen.getByText("“Cassettes” was deleted.")).toBeTruthy();
  });

  it("does nothing when the delete is cancelled", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Cassettes", { selector: "td" });
    fireEvent.click(screen.getByRole("button", { name: "Delete Cassettes" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls(fetchMock, "DELETE")).toHaveLength(0);
  });

  it("explains that a category with products cannot be deleted and keeps it", async () => {
    mockApi({ "DELETE /categories/1": json(409, { detail: "Category still has products" }) });
    renderPage();
    await screen.findByText("Vinyl", { selector: "td" });
    fireEvent.click(screen.getByRole("button", { name: "Delete Vinyl" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete category" }));

    expect((await screen.findByRole("alert")).textContent).toContain("still has products, so it cannot be deleted");
    expect(rowOf("Vinyl")).toBeTruthy();
  });

  it("says when adding is not available yet", async () => {
    mockApi({ "POST /categories": json(405, { detail: "Method Not Allowed" }) });
    renderPage();
    await screen.findByText("Vinyl", { selector: "td" });
    fireEvent.change(screen.getByLabelText("New category"), { target: { value: "CDs" } });
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    expect(await screen.findByText(/Adding categories is not available yet/)).toBeTruthy();
  });
});
