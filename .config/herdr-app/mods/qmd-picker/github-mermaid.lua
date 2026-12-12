-- GitHub-style ```mermaid code blocks drawn as diagrams, as GitHub does.
-- Quarto only draws {mermaid} cells and shows a plain ```mermaid block as code;
-- qmd-view adds this filter for Markdown files that have such blocks.
-- Mermaid is Quarto's own copy (no network); light or dark like the page.

local MERMAID = "/opt/quarto/share/formats/html/mermaid/mermaid.min.js"
local used = false

local function escape(s)
  return (s:gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"))
end

function CodeBlock(el)
  if el.classes[1] ~= "mermaid" then return nil end
  used = true
  -- A div, not a pre: a pre's no-wrap and monospace styles would reach the
  -- labels, which Mermaid then measures wrong (cut-off text).
  return pandoc.RawBlock("html", '<div class="github-mermaid">' .. escape(el.text) .. "</div>")
end

function Pandoc(doc)
  if not used then return nil end
  quarto.doc.add_html_dependency({ name = "github-mermaid", version = "1", scripts = { MERMAID } })
  quarto.doc.include_text("after-body", [[
<style>
  .github-mermaid { white-space: pre; text-align: center; margin: 1.5rem 0; }
  .github-mermaid svg { white-space: normal; }
  .github-mermaid svg p { margin: 0; }
</style>
<script>
  // After the page's fonts load, so labels are measured in the font they're drawn in.
  document.fonts.ready.then(async () => {
    const dark = matchMedia("(prefers-color-scheme: dark)").matches;
    const font = getComputedStyle(document.body).fontFamily;
    mermaid.initialize({ startOnLoad: false, theme: dark ? "dark" : "default", fontFamily: font,
                         themeVariables: { fontFamily: font }, flowchart: { useMaxWidth: true } });
    // Mermaid wraps a long label only when its measured width equals the wrap
    // width exactly; with fractional screen scaling the browser reports e.g.
    // 199.99 for 200, the label stays on one line and its box cuts it off.
    // While Mermaid draws, label sizes are rounded to whole pixels.
    const measure = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      const r = measure.call(this);
      if (!this.closest || !this.closest(".github-mermaid foreignObject")) return r;
      const near = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v);
      return new DOMRect(r.x, r.y, near(r.width), near(r.height));
    };
    try {
      await mermaid.run({ querySelector: ".github-mermaid" });
    } finally {
      Element.prototype.getBoundingClientRect = measure;
    }
  });
</script>
]])
  return nil
end
