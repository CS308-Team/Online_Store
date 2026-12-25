import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ApiError } from "../api/client";
import { AuthContext } from "../auth/context";
import DiscountPage from "../pages/DiscountPage";
import { discountErrorMessage, discountedPrice, validateRate } from "../utils/discount";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const products = [
  { id: 1, name: "Rega Planar 1", model: "P1", category: "Turntables", price: "12500.00", original_price: null, discount_rate: "0.00" },
  { id: 2, name: "Blue Train LP", model: "BN-1577", category: "Vinyl", price: "720.00", original_price: "900.00", discount_rate: "20.00" },
  { id: 3, name: "Kind of Blue LP", model: "CL-1355", category: "Vinyl", price: null, original_price: null, discount_rate: "0.00" },
];

function mockApi(replies = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const key = `${options.method ?? "GET"} ${String(url).replace("/api", "").split("?")[0]}`;
    if (key in replies) return replies[key];
    if (key === "GET /products") return json(200, products);
    return json(404, { detail: "Not Found" });
  });
}
const postCalls = (fetchMock) => fetchMock.mock.calls.filter(([, o]) => o?.method === "POST");

const renderPage = () => render(
  <AuthContext.Provider value={{ auth: { token: "s4les", role: "Sales Manager" }, isLoggedIn: true }}>
    <MemoryRouter initialEntries={["/sales/discounts"]}>
      <Routes><Route path="/sales/discounts" element={<DiscountPage />} /></Routes>
    </MemoryRouter>
  </AuthContext.Provider>
);
const rowOf = (name) => screen.getByText(name).closest("tr");
const select = (name) => fireEvent.click(screen.getByLabelText(`Select ${name}`));
const setRate = (value) => fireEvent.change(screen.getByLabelText("Discount rate (%)"), { target: { value } });
const submit = (name = "Apply discount") => fireEvent.click(screen.getByRole("button", { name }));
const confirmDialog = () => screen.getByRole("dialog");

describe("discount helpers", () => {
  it("checks the rate like the backend: 0 up to below 100, two decimals", () => {
    expect(validateRate("")).toBe("Enter a discount rate.");
    expect(validateRate("abc")).toBe("Enter a rate like 15 or 12.5.");
    expect(validateRate("-5")).toBe("Enter a rate like 15 or 12.5.");
    expect(validateRate("12.345")).toBe("Enter a rate like 15 or 12.5.");
    expect(validateRate("100")).toBe("The rate must be less than 100.");
    expect(validateRate("0")).toBe("");
    expect(validateRate("12.5")).toBe("");
    expect(validateRate("99.99")).toBe("");
  });
  it("calculates from the price before any discount, rounded to cents", () => {
    expect(discountedPrice(products[0], 20)).toBe(10000);
    expect(discountedPrice(products[1], 10)).toBe(810); // from 900, not from 720
    expect(discountedPrice({ price: "99.99", original_price: null }, 33)).toBe(66.99);
    expect(discountedPrice({ price: "10.05", original_price: null }, 50)).toBe(5.03); // half up
  });
  it("explains the backend's answers", () => {
    expect(discountErrorMessage(new ApiError(400, "Products without a price: [3]"))).toContain("Set their price first");
    expect(discountErrorMessage(new ApiError(400, "Product 1 would cost 0 after the discount"))).toContain("free");
    expect(discountErrorMessage(new ApiError(404, "Products not found: [9]"))).toContain("no longer exist");
    expect(discountErrorMessage(new ApiError(403, "Forbidden"))).toContain("not allowed");
  });
});

describe("Discount form (SHOP-269)", () => {
  it("lists products with their price and running discount, and loads them with the token", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer s4les");
    expect(rowOf("Blue Train LP").textContent).toContain("20% off · was ₺900");
    expect(screen.getByLabelText("Select Kind of Blue LP").disabled).toBe(true);
    expect(rowOf("Kind of Blue LP").textContent).toContain("No price yet");
  });

  it("shows the new price of each selected product as the rate is typed", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    select("Rega Planar 1");
    select("Blue Train LP");
    expect(screen.getByText("2 products selected")).toBeTruthy();
    setRate("10");
    expect(rowOf("Rega Planar 1").textContent).toContain("₺11,250");
    expect(rowOf("Blue Train LP").textContent).toContain("₺810");
  });

  it("selects every priced product that is shown", async () => {
    mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    fireEvent.click(screen.getByLabelText("Select all shown products"));
    expect(screen.getByText("2 products selected")).toBeTruthy();
    expect(screen.getByLabelText("Select Kind of Blue LP").checked).toBe(false);
    fireEvent.click(screen.getByLabelText("Select all shown products"));
    expect(screen.getByText("0 products selected")).toBeTruthy();
  });

  it("needs a rate and at least one product, and sends nothing otherwise", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    submit();
    expect(screen.getByText("Enter a discount rate.")).toBeTruthy();
    expect(screen.getByText("Choose at least one product.")).toBeTruthy();
    setRate("100");
    select("Rega Planar 1");
    submit();
    expect(screen.getByText("The rate must be less than 100.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(postCalls(fetchMock)).toHaveLength(0);
  });

  it("asks first, then saves the discount and says how many customers are notified", async () => {
    const fetchMock = mockApi({
      "POST /products/discount": json(200, [
        { product_id: 1, old_price: "12500.00", new_price: "10000.00", original_price: "12500.00", discount_rate: "20", notified_users: 2 },
        { product_id: 2, old_price: "720.00", new_price: "720.00", original_price: "900.00", discount_rate: "20", notified_users: 0 },
      ]),
    });
    renderPage();
    await screen.findByText("Rega Planar 1");
    select("Rega Planar 1");
    select("Blue Train LP");
    setRate("20");
    submit();
    expect(within(confirmDialog()).getByText("Give 20% off on 2 products?")).toBeTruthy();
    expect(postCalls(fetchMock)).toHaveLength(0);
    fireEvent.click(within(confirmDialog()).getByRole("button", { name: "Apply discount" }));

    expect(await screen.findByText(/20% discount saved for 2 products\. 2 customers/)).toBeTruthy();
    const [url, options] = postCalls(fetchMock)[0];
    expect(String(url)).toBe("/api/products/discount");
    expect(JSON.parse(options.body)).toEqual({ product_ids: [1, 2], rate: 20 });
    expect(options.headers.Authorization).toBe("Bearer s4les");
    expect(rowOf("Rega Planar 1").textContent).toContain("20% off · was ₺12,500");
    expect(screen.getByText("0 products selected")).toBeTruthy();
    expect(screen.getByLabelText("Discount rate (%)").value).toBe("");
  });

  it("ends a discount with rate 0", async () => {
    const fetchMock = mockApi({
      "POST /products/discount": json(200, [
        { product_id: 2, old_price: "720.00", new_price: "900.00", original_price: null, discount_rate: "0", notified_users: 0 },
      ]),
    });
    renderPage();
    await screen.findByText("Blue Train LP");
    select("Blue Train LP");
    setRate("0");
    submit("End discount");
    expect(within(confirmDialog()).getByText("End the discount on 1 product?")).toBeTruthy();
    fireEvent.click(within(confirmDialog()).getByRole("button", { name: "End discount" }));
    expect(await screen.findByText("The discount was ended for 1 product.")).toBeTruthy();
    expect(JSON.parse(postCalls(fetchMock)[0][1].body).rate).toBe(0);
    expect(rowOf("Blue Train LP").textContent).not.toContain("% off");
  });

  it("does nothing when the dialog is cancelled", async () => {
    const fetchMock = mockApi();
    renderPage();
    await screen.findByText("Rega Planar 1");
    select("Rega Planar 1");
    setRate("15");
    submit();
    fireEvent.click(within(confirmDialog()).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(postCalls(fetchMock)).toHaveLength(0);
    expect(screen.getByText("1 product selected")).toBeTruthy();
  });

  it("shows the backend's error and keeps the selection", async () => {
    mockApi({ "POST /products/discount": json(400, { detail: "Product 1 would cost 0 after the discount" }) });
    renderPage();
    await screen.findByText("Rega Planar 1");
    select("Rega Planar 1");
    setRate("99.99");
    submit();
    fireEvent.click(within(confirmDialog()).getByRole("button", { name: "Apply discount" }));
    expect((await screen.findByRole("alert")).textContent).toContain("would make a product free");
    expect(screen.getByText("1 product selected")).toBeTruthy();
  });
});
