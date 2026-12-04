import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../auth/context";
import ProductReviews from "../components/ProductReviews";
import StarRating from "../components/StarRating";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const reviewsBody = {
  average_rating: 4.5, rating_count: 2,
  reviews: [
    { id: 1, user_name: "Ayşe", rating: 5, comment: "Warm sound, great pressing.", created_at: "2026-11-30T10:00:00" },
    { id: 2, user_name: "Mert", rating: 4, comment: "Arrived quickly.", created_at: "2026-11-28T10:00:00" },
  ],
};
const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

// Answers like the backend: /reviews (public list), /my-review (this customer), POST /reviews (new review)
function mockApi({ list = reviewsBody, mine = { delivered: true, review: null }, post = { status: 201, body: { id: 9, rating: 4, comment_status: "pending" } } } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith("/my-review")) return ok(mine);
    if (u.endsWith("/reviews") && options.method === "POST") return ok(post.body, post.status);
    if (u.endsWith("/reviews")) return ok(list);
    return ok({}, 404);
  });
}

const renderReviews = (auth = { token: "t0k", role: "Customer" }, logout = vi.fn()) => render(
  <AuthContext.Provider value={{ auth, isLoggedIn: Boolean(auth), logout }}>
    <MemoryRouter initialEntries={["/products/3"]}>
      <ProductReviews productId={3} />
    </MemoryRouter>
  </AuthContext.Provider>
);

describe("StarRating input mode (SHOP-182)", () => {
  it("is a group of 5 radio buttons and reports the chosen star", () => {
    const onChange = vi.fn();
    render(<StarRating value={0} onChange={onChange} />);
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    expect(onChange).toHaveBeenCalledWith(4);
  });

  it("marks the current value as checked", () => {
    render(<StarRating value={3} onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: "3 stars" }).checked).toBe(true);
    expect(screen.getByText("3 / 5")).toBeTruthy();
  });

  it("still shows a read-only average without onChange", () => {
    render(<StarRating value={4.25} count={8} />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByLabelText("Rated 4.3 out of 5")).toBeTruthy();
  });
});

describe("Reviews section (SHOP-186)", () => {
  it("shows the average, the number of ratings and the approved comments", async () => {
    mockApi();
    renderReviews(null);
    expect(await screen.findByText("Warm sound, great pressing.")).toBeTruthy();
    expect(screen.getByText("4.5")).toBeTruthy();
    expect(screen.getByText("2 ratings")).toBeTruthy();
    expect(screen.getByText("Ayşe")).toBeTruthy();
  });

  it("says so when there are no reviews yet", async () => {
    mockApi({ list: { average_rating: null, rating_count: 0, reviews: [] } });
    renderReviews(null);
    expect(await screen.findByText(/No reviews yet/)).toBeTruthy();
  });

  it("shows an error with a working Try again button", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ detail: "boom" }, 500));
    renderReviews(null);
    expect(await screen.findByText("Couldn't load the reviews.")).toBeTruthy();
    spy.mockResolvedValue(ok(reviewsBody));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Arrived quickly.")).toBeTruthy();
  });
});

describe("Review form (SHOP-183, SHOP-184)", () => {
  it("asks guests to log in instead of showing the form", async () => {
    mockApi();
    renderReviews(null);
    await screen.findByText("Ayşe");
    expect(screen.queryByRole("form", { name: "Write a review" })).toBeNull();
    expect(screen.getByRole("link", { name: "Log in" }).getAttribute("href")).toBe("/login");
  });

  it("does not show the form to staff roles", async () => {
    mockApi();
    renderReviews({ token: "t", role: "Product Manager" });
    await screen.findByText("Ayşe");
    expect(screen.queryByRole("form", { name: "Write a review" })).toBeNull();
    expect(screen.queryByText(/Log in/)).toBeNull();
  });

  it("explains that a product must be delivered first", async () => {
    mockApi({ mine: { delivered: false, review: null } });
    renderReviews();
    expect(await screen.findByText(/after it has been delivered to you/)).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Write a review" })).toBeNull();
  });

  it("shows the form to a customer who received the product", async () => {
    mockApi();
    renderReviews();
    expect(await screen.findByRole("form", { name: "Write a review" })).toBeTruthy();
  });

  it("requires a star rating before sending", async () => {
    const spy = mockApi();
    renderReviews();
    fireEvent.click(await screen.findByRole("button", { name: "Send review" }));
    expect(screen.getByText("Choose 1 to 5 stars.")).toBeTruthy();
    expect(spy.mock.calls.some(([, o]) => o?.method === "POST")).toBe(false);
  });

  it("sends the rating and comment, then says the comment awaits approval", async () => {
    const spy = mockApi();
    renderReviews();
    await screen.findByRole("form", { name: "Write a review" });
    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    fireEvent.change(screen.getByLabelText(/Comment/), { target: { value: "  Lovely record  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send review" }));

    const status = await screen.findByText(/Your rating is live now/);
    expect(status.textContent).toContain("Your comment will appear after a product manager approves it.");
    const [url, options] = spy.mock.calls.find(([, o]) => o?.method === "POST");
    expect(String(url)).toBe("/api/products/3/reviews");
    expect(JSON.parse(options.body)).toEqual({ rating: 4, comment: "Lovely record" });
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("only says the rating is live when there is no comment", async () => {
    mockApi({ post: { status: 201, body: { id: 9, rating: 5, comment_status: null } } });
    renderReviews();
    await screen.findByRole("form", { name: "Write a review" });
    fireEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Send review" }));
    expect((await screen.findByText(/Your rating is live now/)).textContent).toBe("Thanks! Your rating is live now.");
  });

  it("reloads the list after sending so the average includes the new rating", async () => {
    const spy = mockApi();
    renderReviews();
    await screen.findByRole("form", { name: "Write a review" });
    const before = spy.mock.calls.filter(([u, o]) => String(u).endsWith("/reviews") && o?.method === "GET").length;
    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Send review" }));
    await screen.findByText(/Your rating is live now/);
    await vi.waitFor(() => {
      const after = spy.mock.calls.filter(([u, o]) => String(u).endsWith("/reviews") && o?.method === "GET").length;
      expect(after).toBe(before + 1);
    });
  });

  it("shows the backend's refusal when the product was not delivered", async () => {
    mockApi({ post: { status: 403, body: { detail: "You can only review products delivered to you" } } });
    renderReviews();
    await screen.findByRole("form", { name: "Write a review" });
    fireEvent.click(screen.getByRole("radio", { name: "3 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Send review" }));
    expect(await screen.findByText("You can only review products that were delivered to you.")).toBeTruthy();
  });

  it("shows the customer's earlier review and its approval status instead of the form", async () => {
    mockApi({ mine: { delivered: true, review: { id: 4, rating: 2, comment: "Scratched.", comment_status: "pending" } } });
    renderReviews();
    const mine = await screen.findByText("Your review");
    const box = mine.closest("div");
    expect(within(box).getByText("“Scratched.”")).toBeTruthy();
    expect(within(box).getByText("Your comment is waiting for a product manager’s approval.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Write a review" })).toBeNull();
  });

  it("logs out when the token is refused", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).endsWith("/my-review") ? ok({ detail: "Invalid token" }, 401) : ok(reviewsBody));
    const logout = vi.fn();
    renderReviews({ token: "old", role: "Customer" }, logout);
    await vi.waitFor(() => expect(logout).toHaveBeenCalled());
  });
});
