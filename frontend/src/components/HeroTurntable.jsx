import markUrl from "../assets/brand/mark.svg";

// SHOP-190: Turntable drawing for the home page hero. The record turns at
// 33⅓ rpm like VinylLoader; with "reduce motion" on it turns slowly
// (rule in styles/components.css). Decorative only, hidden from screen readers.
export default function HeroTurntable() {
  return (
    <div className="tt" aria-hidden="true">
      <div className="tt-platter">
        <div className="tt-record">
          <div className="tt-label">
            <span className="vinyl-mark" style={{ "--src": `url(${markUrl})` }} />
          </div>
        </div>
      </div>
      <div className="tt-arm">
        <span className="tt-arm-base" />
        <span className="tt-arm-rod" />
        <span className="tt-arm-head" />
      </div>
      <span className="tt-knob tt-knob-1" />
      <span className="tt-knob tt-knob-2" />
      <span className="tt-light" />
    </div>
  );
}
