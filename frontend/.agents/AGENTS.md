# Hafizun Frontend Design System & AI Agent Rules

This document specifies the design guidelines, development rules, color systems, and UI constraints for Hafizun. Any AI agent modifying or extending the frontend codebase MUST strictly adhere to these rules to maintain visual excellence, premium feel, and respect for Quranic text, while exercising design creativity.

---

## 1. Visual Aesthetics & Premium Feel
Hafizun uses a **modern, premium, and clean design system** that blends Islamic/Qur'an application tradition with state-of-the-art web design (glassmorphism, radial gradients, glowing accents, and micro-animations).

*   **Design Freedom & Creativity:** AI agents should exercise their own intelligence, taste, and ideas to build modern interfaces. Rather than following rigid rules, focus on these visual design concepts:
    *   **Creative Surface Styles:** Use modern container designs like glassmorphism (translucent backgrounds with blur filters, subtle gold borders, and glowing drop-shadows) rather than standard flat borders or basic gray boxes.
    *   **Ambient Glows:** Use soft radial gradients and backlight effects (such as low-opacity gold glow blobs) to add depth, hierarchy, and a luxurious feel to page backgrounds and section breaks.
    *   **Micro-interactions & Animations:** Hover states must feel organic, responsive, and alive. Use transitions like smooth scaling, subtle rotational offsets when hovered, and color transitions to add polish.
    *   **Fluid Transitions:** Ensure buttons, card items, and interactive components feature smooth transition transitions (e.g., `transition-all duration-300`).

---

## 2. Strictly Curated Color Palette
To preserve brand cohesion, the application must stay clean and unified. Do not introduce generic colors (e.g., pure blue, raw green, or default red). Focus on the core brand palette:

| Color Name | Color Value (HEX) | Purpose / Usage |
| :--- | :--- | :--- |
| **Marble** | `#faf9f5` | Main body background for Light Theme; represents purity and elegant paper. |
| **Kiswah** | `#0d0d0d` | Main dark theme accent & background; inspired by the deep black Kaaba cover. |
| **Charcoal**| `#1a1a1a` | Light theme body text and dark UI elements. |
| **Gold (DEFAULT)** | `#cfa83c` | Primary brand color, active navigation tabs, active steps, borders, and glows. |
| **Gold (Light)** | `#f3e5ab` | Light gold accent for secondary labels and subtle theme gradients. |
| **Gold (Dark)** | `#aa7c11` | Dark gold for text contrast or hover borders. |
| **Gold (Bright)**| `#ffd700` | Bright gold for high-attention interactive points. |

*Note: Theme switching should target `[data-theme="dark"]` and `[data-theme="light"]` wrapper properties. See **Section 10** — both themes are mandatory, never light-only or dark-only.*

---

## 3. Typography & RTL Support
Hafizun is an Arabic-first application.

*   **RTL Orientation:** The root HTML uses `dir="rtl"`. Layout offsets, margin alignments, padding directions, and flexbox justification must respect RTL flow.
*   **UI Typography (Cairo):** Use the `Cairo` font family globally for UI text, menus, forms, buttons, and settings.
*   **Qur'an Typography (Amiri):** Use the `Amiri` serif font family exclusively for displaying Quranic verses and text.
    *   Apply classes `.font-quran`, `.font-arabic`, or `.font-amiri` to ensure proper script rendering.

---

## 4. STRICT RULE: Emojis vs. Icons
*   **NO Emojis:** Do not use any graphical emojis (e.g., ✨, 🌟, 📚, 🤖, 🕌) in the user interface. Emojis break the premium, professional feel of the application.
*   **Use SVGs / Icons Only:** Always use clean, vector SVG icons (such as Lucide icons).
    *   Make sure SVGs are inline or handled via Angular components.
    *   Icons should use customized stroke widths and scale dynamically to fit the visual density of the section.
    *   If a visual divider is needed, use geometric symbols like gold stars (✦) or thin gradients.

---

## 5. STRICT RULE: Image Generation and Quranic Verses
*   **NO Quranic Verses in Images:** Never use, generate, or display any image files (PNG, JPG, SVG, WebP) that contain written Quranic verses (ayahs).
*   **Reasoning:** 
    *   AI models and image generation tools frequently distort Arabic text and calligraphy, causing typographic/theological errors.
    *   Quranic text must remain fully accessible, screen-readable, selectable, and accurate.
*   **How to display Verses:** All Quranic verses must be rendered in pure HTML/CSS text using the `Amiri` font and proper styling.

---

## 6. Mobile-First & Responsiveness Guidelines
All new features and layouts must be designed using the **mobile-first** approach. Style for mobile screens first (without breakpoint prefixes), and then scale up for tablet/desktop using breakpoint media queries.

*   **Default Styles (Mobile-First):** Build everything to fit seamlessly on a standard smartphone screen. Use single-column structures, compressed margins, and vertical stacking.
*   **Responsive Breakpoints:** Use standard Tailwind breakpoints (`sm:`, `md:`, `lg:`, `xl:`) to adapt layouts for wider viewports.
*   **Fluid Typography:** Use fluid spacing or font sizes (e.g., responsive Tailwind sizes or `clamp()`) to avoid harsh size breaks.
*   **Dual Layout Navigation System:**
    *   **On Mobile:** Use a fixed bottom navigation bar that sits at the bottom of the screen. Include a floating action button (FAB) in the center with a high z-index.
    *   **On Tablet/Desktop:** Hide the bottom nav and show a fixed sidebar on the right side of the screen.
*   **Grid Layouts:** Grid columns must stack dynamically. Cards must take up full width on mobile (`grid-cols-1`) and transition to multiple columns (`sm:grid-cols-2 lg:grid-cols-3`) on larger screens.

---

## 7. Premium UI/UX & Touch Interactive Details
To create an elite user experience, interactive elements must feel tactile, organic, and easy to use on touch screens.

*   **Touch Targets (UX):** All clickable items (buttons, links, form inputs, navigation items) must have a minimum touch target size of **48px x 48px** to prevent accidental clicks on mobile devices.
*   **Pressed States (Mobile Feedback):**
    *   Provide active states using the `:active` pseudo-class or active transition classes. Clicked buttons must scale down slightly to indicate they were pressed.
    *   Use smooth, natural transitions for active pressed states.
*   **Form Control UI/UX Pattern:**
    *   **Wrapper:** Place form controls inside clear wrapper elements that position icons absolutely.
    *   **Icons:** Place icons consistently so they do not overlap text input.
    *   **Focus Interaction:** On focus-within, transition colors and size properties to indicate the active input state.
    *   **Checkbox UX:** Use customized checkboxes. Do not show the default browser checkbox. Checkmarks should scale/fade into view when checked.
    *   **Error Indicators:** Inputs with validation errors must trigger a shake animation and display a clear, readable error message directly underneath.

---

## 8. Modern & Premium Layout Ideas
Avoid simple lists or standard cards. Use these elite UI/UX patterns:

*   **Bento Grid Layouts:** Display feature boards, statistics, and profile details using a Bento grid structure (asymmetric grid blocks of varying widths and heights, utilizing grid spans).
*   **Scroll-Linked Horizontal Timelines:** For progress paths or usage instructions, utilize a vertical sticky container that translates cards horizontally relative to the page scroll percentage.
*   **Ambient Glow Overlays:** Use absolute-positioned, rounded divs with large blur filters and low-opacity gold backgrounds to simulate premium stage lighting.
*   **Seamless Marquee Ticker:** For high-value stats or feature indicators, use infinite scrolling ticker ribbons with edge-fade gradient masks to mask raw left/right cuts.
*   **Bottom Sheet Modals (Mobile UX):** On mobile, modal screens should slide up from the bottom of the screen (bottom sheets) with rounded top corners, rather than appearing as a standard centered pop-up box.

---

## 9. Architectural & Component Structure Guidelines
To keep the codebase maintainable, modular, and easy to test, follow these architectural constraints:

*   **Deconstruct Large Views (No Monoliths):** Big dashboard pages, feature paths, or marketing sections (like the Landing Page) must not be written as a single monolithic component file.
    *   **Rule:** Break down complex templates into smaller, dedicated sub-components.
    *   **Organization:** Create a `/components` subfolder inside the feature module directory (e.g., `src/app/features/hello/components/`) to store these nested views.
*   **Smart vs. Presentational Component Pattern:**
    *   **Smart (Orchestrator) Component:** The parent view component (e.g., `landing.component.ts`) should act as the coordinator. It manages API state, routing actions, authentication checks, and binds general data streams.
    *   **Presentational (Dumb) Components:** Children (e.g., `hero`, `about-us`, `bento-features`) must focus on layout presentation and visual details. They receive inputs (`@Input` / Signal inputs) and notify the parent of events (`@Output` / output emitters) rather than managing backend network requests directly.
*   **CSS Scoping and Encapsulation:**
    *   Write page-specific styles directly in the component's `.css` stylesheet. Avoid writing inline `<style>` tags or arbitrary inline styles in HTML templates.
    *   Only styles shared globally (such as custom form designs like `.auth-card` inputs, main layout shells, and shared structural keyframes) should live inside the global `src/styles.css` file.

---

## 10. STRICT RULE: Dual Theme — Light & Dark Must Work Together
Every new or updated UI surface MUST be designed and styled for **both** `[data-theme="light"]` and `[data-theme="dark"]` at the same time. Shipping a component that only looks correct in one theme is a rule violation.

*   **Design both themes in the same change:** Do not finish light mode first and “add dark later.” Backgrounds, text, borders, icons, buttons, inputs, banners, toasts, spinners, disabled/loading states, and hover/focus states must all have intentional light and dark variants.
*   **Use the brand palette for both themes:**
    *   **Light:** Marble (`#faf9f5`) surfaces, Charcoal (`#1a1a1a`) text, Gold accents.
    *   **Dark:** Kiswah (`#0d0d0d`) / deep charcoal surfaces, Marble / light-gold readable text, Gold accents (`#cfa83c`, `#f3e5ab`).
    *   Never rely on default browser colors, raw red/green/blue, or semi-transparent white boxes that become washed-out panels in dark mode.
*   **Theme targeting (Angular encapsulation):**
    *   Theme is applied on `document.documentElement` via `data-theme` (`ThemeService`).
    *   In **component-scoped CSS**, prefer `:host-context([data-theme="dark"])` / `:host-context([data-theme="light"])` so dark/light overrides actually apply.
    *   In **global** `styles.css`, use `[data-theme="dark"] ...` / `[data-theme="light"] ...`.
    *   Prefer CSS variables / shared tokens when available; do not hard-code a single theme’s colors as the only style.
*   **Contrast & states:** Labels, muted text, email/info boxes, primary buttons, disabled buttons, and loading spinners must remain readable in both themes (WCAG-minded contrast). Spinners must use visible SVG/`currentColor`, not empty animated elements.
*   **No theme-blind shortcuts:** Avoid `opacity`-only “fixes” that make gold buttons look muddy in dark mode, or light glass panels that stay bright on Kiswah backgrounds.

---

## 11. STRICT RULE: Verify New Components Against These Rules
After creating or significantly changing any component, the agent MUST **test and self-review** before considering the work done. Do not hand off untested UI.

### Required verification steps
1. **Run / open the screen** in the app (or rebuild and navigate to the route) so the component is actually visible.
2. **Toggle Light and Dark** with the theme switch and confirm both look correct (see Section 10).
3. **Check interactive states:** default, hover, `:active`/pressed, focus-visible, disabled, loading/spinner, error, and empty states if they exist.
4. **Check responsive behavior:** mobile-first layout, then wider breakpoints; touch targets ≥ 48×48px.
5. **Walk the AGENTS checklist** below and fix any failure before finishing.

### Post-component compliance checklist
```
Component QA (must pass before delivery):
- [ ] Light mode: backgrounds, text, borders, icons, CTAs all readable and on-brand
- [ ] Dark mode: same elements readable; no leftover light-only panels or low-contrast labels
- [ ] Colors only from the Hafizun palette (Section 2) — no generic blue/red/green
- [ ] No emojis; SVG icons only (Section 4)
- [ ] No Quranic verses inside images (Section 5)
- [ ] RTL-safe spacing/alignment; Cairo for UI text
- [ ] Loading/disabled/error states styled for BOTH themes
- [ ] Mobile-first + reasonable desktop layout
- [ ] Component structure follows Section 9 (scoped CSS, no monolith dump if large)
- [ ] Theme selectors work with encapsulation (:host-context or global [data-theme])
```

*If any checklist item fails, fix it in the same task. Do not leave “dark mode polish” or “verify later” as follow-up work.*
