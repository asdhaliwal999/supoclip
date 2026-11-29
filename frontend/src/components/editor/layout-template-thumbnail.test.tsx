import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LAYOUT_TEMPLATES } from "@/lib/editor/document";
import { LayoutTemplateThumbnail } from "./layout-template-thumbnail";

describe("LayoutTemplateThumbnail", () => {
  it("renders a miniature 9:16 svg preview for every defined layout template", () => {
    for (const tmpl of LAYOUT_TEMPLATES) {
      const { container, unmount } = render(
        <LayoutTemplateThumbnail templateId={tmpl.id} active={false} />
      );
      const svg = container.querySelector("svg");
      expect(svg).toBeInTheDocument();
      expect(svg?.getAttribute("viewBox")).toBe("0 0 36 64");
      // Must contain rect elements for screen background and layout boxes
      const rects = container.querySelectorAll("rect");
      expect(rects.length).toBeGreaterThanOrEqual(tmpl.boxCount);
      unmount();
    }
  });

  it("applies active styles when active prop is true", () => {
    const { container } = render(
      <LayoutTemplateThumbnail templateId="split" active={true} size="md" />
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("ring-1.5");
    expect(wrapper.className).toContain("ring-emerald-500");
  });

  it("assigns size-full class and inline 100% width/height to SVG to avoid button size-4 override", () => {
    const { container } = render(<LayoutTemplateThumbnail templateId="split" />);
    const svg = container.querySelector("svg");
    expect(svg?.classList.contains("size-full")).toBe(true);
    expect(svg?.style.width).toBe("100%");
    expect(svg?.style.height).toBe("100%");
  });
});
