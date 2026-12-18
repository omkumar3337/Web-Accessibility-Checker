/**
 * Plain-English explanations for common axe-core rules.
 *
 * Keyed by axe rule id. When a rule is not in this file, the Worker falls back
 * to axe-core's own help text and generic "who / fix" wording.
 *
 * Fields:
 *   title   short name of the problem
 *   what    what is wrong (plain English, no jargon)
 *   who     who it affects and how
 *   fix     how to fix it
 *   example an optional short code sample showing a fix
 */

export interface Explanation {
  title: string;
  what: string;
  who: string;
  fix: string;
  example?: string;
}

export const EXPLANATIONS: Record<string, Explanation> = {
  "image-alt": {
    title: "Image has no text alternative",
    what: "An image has no alt attribute (or an empty one where a description is needed), so screen readers have nothing to announce in its place.",
    who: "People who are blind or use screen readers, and people on slow connections who turn images off.",
    fix: "Add an alt attribute that describes what the image conveys, in a few words. If the image is purely decorative, use alt=\"\" so screen readers skip it.",
    example: `<img src="/images/team.jpg" alt="The five members of our design team">

<!-- Decorative image: skip it for screen readers -->
<img src="/images/divider.svg" alt="">`,
  },

  "color-contrast": {
    title: "Text has low colour contrast",
    what: "The text colour is too close in brightness to the background behind it, so the text is hard to read.",
    who: "People with low vision, colour blindness, and anyone reading on a bright screen or in glare.",
    fix: "Darken the text or lighten the background until the contrast ratio is at least 4.5:1 for normal text, or 3:1 for large text (24px+, or 19px+ bold). Any free contrast checker will tell you the ratio.",
    example: `/* Before: #8a8a8a on white = about 3.4:1 (fails AA) */
color: #8a8a8a;

/* After: #595959 on white = about 7:1 (passes AA) */
color: #595959;`,
  },

  label: {
    title: "Form field has no label",
    what: "A form field is not connected to any label, so assistive technology cannot say what the field is for.",
    who: "Screen reader users, and voice-control users who cannot say the field's name to focus it.",
    fix: "Give the input an id and add a <label> with a matching for attribute. If a visible label is not possible, use aria-label or aria-labelledby.",
    example: `<label for="email">Email address</label>
<input id="email" type="email" name="email">

<!-- Icon-only field with no room for a visible label -->
<input type="search" aria-label="Search products">`,
  },

  "button-name": {
    title: "Button has no readable name",
    what: "A button contains no text (often it is an icon or an image without alt), so screen readers announce it as just \"button\".",
    who: "Screen reader users and voice-control users, who need to know what a button does before pressing it.",
    fix: "Put visible text inside the button, or give the icon a label with aria-label. Hide decorative icons with aria-hidden=\"true\".",
    example: `<button type="button" aria-label="Close dialog">
  <svg aria-hidden="true" focusable="false"><!-- icon paths --></svg>
</button>`,
  },

  "link-name": {
    title: "Link has no readable name",
    what: "A link has no text a screen reader can announce. It may be empty, an image without alt text, or an icon.",
    who: "Screen reader users who jump between links or open a list of all links on the page.",
    fix: "Put meaningful text inside the link, or add aria-label. If the link wraps only an image, give the image an alt attribute.",
    example: `<!-- Before: an icon with no text or label -->
<a href="/cart"><svg><!-- icon --></svg></a>

<!-- After -->
<a href="/cart" aria-label="Shopping cart, 2 items">
  <svg aria-hidden="true" focusable="false"><!-- icon --></svg>
</a>`,
  },

  "html-has-lang": {
    title: "Page language is not declared",
    what: "The <html> element has no lang attribute, so screen readers do not know which language to pronounce the page in.",
    who: "Screen reader users, who may hear the page read with the wrong accent and pronunciation rules.",
    fix: "Add a lang attribute to the opening <html> tag with the page's language code (for example en, en-GB, es, hi).",
    example: `<!doctype html>
<html lang="en">`,
  },

  "document-title": {
    title: "Page has no title",
    what: "The page has no <title> element, or it is empty, so browser tabs, bookmarks and screen readers have nothing to name the page with.",
    who: "Screen reader users, who hear the title when the page loads, and anyone with several tabs open.",
    fix: "Add a unique, descriptive <title> inside <head>. Put the page-specific part first.",
    example: `<title>Pricing — Acme Studio</title>`,
  },

  "heading-order": {
    title: "Heading levels are skipped",
    what: "A heading drops by more than one level (for example from <h1> straight to <h3>), which breaks the page's outline.",
    who: "Screen reader users who navigate by heading level, and anyone relying on a logical document structure.",
    fix: "Use headings in order: h1, then h2, then h3. Change the tag itself, not just the font size. Several h1s are allowed; skipping levels is not.",
    example: `<!-- Before -->
<h2>Services</h2>
<h4>Web design</h4>

<!-- After -->
<h2>Services</h2>
<h3>Web design</h3>`,
  },

  "landmark-one-main": {
    title: "Page has no main landmark",
    what: "The content is not wrapped in a <main> element, so assistive technology cannot jump straight to the main content.",
    who: "Keyboard and screen reader users who want to skip repeated navigation to reach the content.",
    fix: "Wrap the primary content of the page (once) in a <main> element. Keep headers, navigation and footers outside it.",
    example: `<body>
  <header><!-- logo, menu --></header>
  <main>
    <h1>About us</h1>
    <!-- page content -->
  </main>
  <footer><!-- links --></footer>
</body>`,
  },

  region: {
    title: "Content sits outside a landmark",
    what: "Some visible content is not inside a landmark (header, nav, main, aside or footer), so screen reader users cannot skip past it.",
    who: "Screen reader users who navigate by landmarks.",
    fix: "Move the content inside <main>, or wrap it in the right landmark: <header>, <nav>, <main>, <aside> or <footer>.",
    example: `<main>
  <h1>Contact us</h1>
  <p>Open Monday to Friday, 9am–5pm.</p>
</main>`,
  },

  "aria-allowed-attr": {
    title: "ARIA attribute is not allowed on this element",
    what: "An element uses an ARIA attribute that is not valid for its role (for example aria-checked on a plain <div> or <a>).",
    who: "Screen reader users, who get incorrect or missing information about the control.",
    fix: "Remove the attribute, or give the element the role that supports it.",
    example: `<div role="checkbox" aria-checked="false" tabindex="0">Email me offers</div>`,
  },

  "aria-hidden-focus": {
    title: "Hidden element can still receive focus",
    what: "An element inside aria-hidden=\"true\" is still focusable (a link, button or element with tabindex), so keyboard users can land on something screen readers do not announce.",
    who: "Keyboard and screen reader users, who lose their place when focus disappears into an invisible element.",
    fix: "Remove the element from the tab order (tabindex=\"-1\" or disabled), or do not hide it with aria-hidden. Use the hidden attribute or display:none if it should be completely gone.",
    example: `<!-- Before -->
<div aria-hidden="true"><a href="/offers">Offers</a></div>

<!-- After: hidden from everyone, including the keyboard -->
<div hidden><a href="/offers">Offers</a></div>`,
  },

  "aria-valid-attr-value": {
    title: "ARIA attribute has an invalid value",
    what: "An ARIA attribute points to an id that does not exist, or has a value that is not allowed (for example aria-expanded=\"yes\" instead of \"true\").",
    who: "Screen reader users, who get no relationship or the wrong state for the control.",
    fix: "Check the spelling of the value, and make sure every id referenced by aria-labelledby, aria-describedby or aria-controls exists on the page.",
    example: `<span id="password-hint">Use at least 12 characters</span>
<input type="password" aria-describedby="password-hint">`,
  },

  "aria-required-children": {
    title: "ARIA role is missing required children",
    what: "An element has a role that must contain specific child roles (for example role=\"list\" needs role=\"listitem\" children), but they are missing.",
    who: "Screen reader users, who are told there is a list or menu but cannot navigate its items.",
    fix: "Add the required children (role=\"listitem\", role=\"option\", role=\"tab\"), or switch to native HTML elements such as <ul> and <li>.",
    example: `<!-- Before: a list with no list items -->
<div role="list">
  <a href="/design">Design</a>
</div>

<!-- After -->
<ul>
  <li><a href="/design">Design</a></li>
</ul>`,
  },

  "aria-required-parent": {
    title: "ARIA child is outside its required parent",
    what: "An element has a role such as role=\"listitem\" or role=\"option\", but it is not inside the parent role that role requires, so the structure is broken.",
    who: "Screen reader users navigating by lists, tabs or menus.",
    fix: "Place the element inside its required parent (role=\"list\", role=\"tablist\", role=\"menu\"), or use native HTML list, tab or select patterns.",
    example: `<div role="list">
  <div role="listitem">Design</div>
  <div role="listitem">Development</div>
</div>`,
  },

  "aria-roles": {
    title: "Invalid ARIA role",
    what: "An element has a role value that does not exist, often because of a typo such as role=\"buton\".",
    who: "Screen reader users, who hear the element as a generic group instead of what it really is.",
    fix: "Use a valid ARIA role, or better, use the native element: <button>, <nav>, <dialog>.",
    example: `<!-- Before -->
<div role="buton">Save</div>

<!-- After -->
<button type="submit">Save</button>`,
  },

  "aria-prohibited-attr": {
    title: "ARIA attribute is not allowed here",
    what: "An element has an ARIA attribute that is not allowed on it at all, such as aria-label on a plain <div> with no role.",
    who: "Screen reader users, who gain nothing from it or hear conflicting information.",
    fix: "Remove the attribute, or give the element a role that supports it. For a generic container, use a heading to give it a name instead.",
    example: `<!-- Before: aria-label on a plain div is ignored by most screen readers -->
<div aria-label="Pricing plans">…</div>

<!-- After -->
<section aria-labelledby="pricing-heading">
  <h2 id="pricing-heading">Pricing plans</h2>
  …
</section>`,
  },

  "aria-dialog-name": {
    title: "Dialog has no accessible name",
    what: "An element with role=\"dialog\" or role=\"alertdialog\" has no label, so screen readers announce only \"dialog\".",
    who: "Screen reader users, who do not know what the dialog is for.",
    fix: "Add aria-labelledby pointing to the dialog's heading, or use aria-label.",
    example: `<div role="dialog" aria-modal="true" aria-labelledby="dialog-title">
  <h2 id="dialog-title">Delete project?</h2>
  <p>This cannot be undone.</p>
</div>`,
  },

  "aria-input-field-name": {
    title: "Custom input field has no accessible name",
    what: "An element with a custom input role (for example role=\"combobox\" or role=\"slider\") has no label.",
    who: "Screen reader users, who hear the control's role but not what it is for.",
    fix: "Add aria-label or aria-labelledby pointing to a visible label, or use a native HTML input.",
    example: `<label for="volume">Volume</label>
<input id="volume" type="range" min="0" max="100">`,
  },

  "aria-toggle-field-name": {
    title: "Custom toggle has no accessible name",
    what: "An element with a toggle role (for example role=\"switch\" or role=\"checkbox\") has no label.",
    who: "Screen reader users, who hear \"checkbox\" or \"switch\" without knowing what it turns on or off.",
    fix: "Add aria-label or aria-labelledby to the toggle, or use a native <input type=\"checkbox\"> with a <label>.",
    example: `<label>
  <input type="checkbox" role="switch">
  Email me offers
</label>`,
  },

  "aria-command-name": {
    title: "Custom button or link has no accessible name",
    what: "An element with role=\"button\", role=\"link\" or another command role has no readable name.",
    who: "Screen reader users, who cannot tell what the control does.",
    fix: "Add text inside the element or an aria-label, or replace the custom control with a real <button> or <a href>.",
    example: `<button type="button">Print this page</button>`,
  },

  "form-field-multiple-labels": {
    title: "Form field has more than one label",
    what: "An input is connected to two or more <label> elements, so assistive technology may announce conflicting names.",
    who: "Screen reader users, who hear a doubled or confusing label.",
    fix: "Keep one <label> per field. Turn the second one into a hint linked with aria-describedby, or into plain text.",
    example: `<label for="phone">Phone number</label>
<p id="phone-hint">Include the country code.</p>
<input id="phone" type="tel" aria-describedby="phone-hint">`,
  },

  "select-name": {
    title: "Dropdown has no label",
    what: "A <select> element has no label, so a screen reader announces its value without saying what it controls.",
    who: "Screen reader users and voice-control users.",
    fix: "Add a <label> whose for attribute matches the select's id, or an aria-label if there is no room for a visible label.",
    example: `<label for="country">Country</label>
<select id="country" name="country">
  <option>United Kingdom</option>
  <option>India</option>
</select>`,
  },

  "label-title-only": {
    title: "Form field is labelled only by a tooltip",
    what: "An input gets its name only from a title attribute (a hover tooltip). Touch and keyboard users do not see tooltips, and many screen readers ignore them.",
    who: "Screen reader users, touch users and voice-control users.",
    fix: "Add a real <label>, or aria-label if there is genuinely no space for visible text.",
    example: `<label for="name">Your name</label>
<input id="name" type="text" autocomplete="name">

<!-- No room for a visible label -->
<input type="search" aria-label="Search">`,
  },

  "frame-title": {
    title: "Embedded frame has no title",
    what: "An <iframe> has no title attribute, so screen readers cannot tell users what the embedded content is.",
    who: "Screen reader users, who hear only \"frame\" and do not know whether to enter it.",
    fix: "Add a short title describing the embedded content. If the iframe is hidden or purely decorative, hide it from assistive technology instead.",
    example: `<iframe
  src="https://www.youtube.com/embed/abc123"
  title="Video: How to run an accessibility audit"
  allowfullscreen
></iframe>`,
  },

  "input-button-name": {
    title: "Input button has no readable name",
    what: "An <input type=\"button\">, submit or reset button has no value, so it has no accessible name.",
    who: "Screen reader users, who hear \"button\" with no label.",
    fix: "Add a value attribute containing the button text.",
    example: `<input type="submit" value="Send message">`,
  },

  "input-image-alt": {
    title: "Image button has no text alternative",
    what: "An <input type=\"image\"> has no alt attribute, so the image button has no name.",
    who: "Screen reader users, who cannot tell what the image button does.",
    fix: "Add an alt attribute describing the action.",
    example: `<input type="image" src="/images/search.png" alt="Search">`,
  },

  "object-alt": {
    title: "Embedded object has no text alternative",
    what: "An <object> element has no text content or accessible name, so assistive technology cannot say what it is.",
    who: "Screen reader users, who miss whatever the object conveys.",
    fix: "Add meaningful title or aria-label text to the object, and fallback text inside it for browsers that cannot display it.",
  },

  "video-caption": {
    title: "Video has no captions",
    what: "A <video> element has no captions track, so deaf and hard-of-hearing users get no text for the audio.",
    who: "Deaf and hard-of-hearing users, and anyone watching without sound.",
    fix: "Add a WebVTT captions track to the video, or host the video on a platform that provides captions, such as YouTube.",
    example: `<video controls src="/videos/tour.mp4">
  <track kind="captions" src="/videos/tour.en.vtt" srclang="en" label="English" default>
</video>`,
  },

  "audio-caption": {
    title: "Audio has no captions or transcript",
    what: "An <audio> element has no captions track, so people who cannot hear it get nothing.",
    who: "Deaf and hard-of-hearing users.",
    fix: "Add a captions track, or provide a text transcript next to the player.",
    example: `<audio controls src="/audio/interview.mp3">
  <track kind="captions" src="/audio/interview.en.vtt" srclang="en" label="English" default>
</audio>`,
  },

  "svg-img-alt": {
    title: "SVG image has no accessible name",
    what: "An <svg> marked as an image (role=\"img\") has no title, aria-label or aria-labelledby, so it has no accessible name.",
    who: "Screen reader users, who hear \"graphic\" without knowing what it shows.",
    fix: "Add a <title> as the first child of the SVG, or use aria-label. Mark decorative SVGs with aria-hidden=\"true\" and focusable=\"false\".",
    example: `<svg role="img" aria-labelledby="chart-title" viewBox="0 0 320 180">
  <title id="chart-title">Sales rose 24% in 2026</title>
  <!-- shapes -->
</svg>`,
  },

  list: {
    title: "List markup is broken",
    what: "A <ul> or <ol> contains something other than <li> elements, so its structure is invalid.",
    who: "Screen reader users, who are told how many items the list has and may get the wrong count.",
    fix: "Put <li> elements directly inside <ul> or <ol>, and move anything else outside the list.",
    example: `<ul>
  <li>Design</li>
  <li>Development</li>
</ul>`,
  },

  listitem: {
    title: "List item is not inside a list",
    what: "An <li> element is used outside <ul>, <ol> or <menu>, so assistive technology does not treat it as a list item.",
    who: "Screen reader users, who lose the list structure and item counts.",
    fix: "Wrap the <li> elements in a <ul> or <ol>, or change the element to a <div> or <p> if it is not really a list.",
    example: `<!-- Before -->
<span><li>Design</li></span>

<!-- After -->
<ul>
  <li>Design</li>
</ul>`,
  },

  "definition-list": {
    title: "Definition list markup is broken",
    what: "A <dl> contains content other than <dt> and <dd> elements (optionally grouped in a single <div>).",
    who: "Screen reader users, who lose the term and definition relationship.",
    fix: "Put only <dt>, <dd> (or one wrapping <div> per group) directly inside <dl>.",
    example: `<dl>
  <dt>Turnaround time</dt>
  <dd>Five working days</dd>
</dl>`,
  },

  dlitem: {
    title: "Definition term or description is outside a list",
    what: "A <dt> or <dd> element appears without a <dl> parent.",
    who: "Screen reader users, who lose the definition list structure.",
    fix: "Wrap the <dt> and <dd> pair in a <dl>.",
    example: `<dl>
  <dt>Turnaround time</dt>
  <dd>Five working days</dd>
</dl>`,
  },

  "td-headers-attr": {
    title: "Table header reference is invalid",
    what: "A table cell's headers attribute points to an id that is not a <th> in the same table.",
    who: "Screen reader users, who hear the wrong column or row header for the cell.",
    fix: "Point headers at real <th> ids in the same table, or simpler, use scope=\"col\" or scope=\"row\" on the headers and drop the headers attribute.",
    example: `<table>
  <tr><th scope="col">Plan</th><th scope="col">Price</th></tr>
  <tr><th scope="row">Starter</th><td>£9/month</td></tr>
</table>`,
  },

  "th-has-data-cells": {
    title: "Table header has no data cells",
    what: "A <th> does not appear to label any data cell, so the table's structure is unclear.",
    who: "Screen reader users navigating the table cell by cell.",
    fix: "Make sure each <th> labels at least one <td> in its row or column, and set scope to say which direction it applies to.",
    example: `<table>
  <tr><th scope="col">Plan</th><th scope="col">Price</th></tr>
  <tr><th scope="row">Starter</th><td>£9/month</td></tr>
</table>`,
  },

  "scope-attr-valid": {
    title: "Invalid scope on a table header",
    what: "A scope attribute on a <th> has a value that does not make sense in that position, for example scope=\"col\" on a header that spans rows.",
    who: "Screen reader users, who hear the wrong header associated with a cell.",
    fix: "Use scope=\"col\" for column headers and scope=\"row\" for row headers, and check the values match the table layout.",
  },

  "meta-viewport": {
    title: "Zoom is disabled on mobile",
    what: "The viewport meta tag sets user-scalable=no or maximum-scale to less than 5, which stops many mobile browsers from pinch-zooming.",
    who: "People with low vision who zoom in to read text.",
    fix: "Remove user-scalable=no and maximum-scale (or set maximum-scale to at least 5). iOS Safari ignores these settings, but many Android browsers honour them.",
    example: `<!-- Before -->
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">

<!-- After -->
<meta name="viewport" content="width=device-width, initial-scale=1">`,
  },

  "target-size": {
    title: "Touch target is too small",
    what: "A clickable control is smaller than 24 by 24 CSS pixels, or sits too close to another control, so it is hard to tap accurately (WCAG 2.2, 2.5.8).",
    who: "People with motor impairments or tremors, and anyone using a phone one-handed.",
    fix: "Make the control at least 24 by 24 pixels, or add padding so its tappable area is bigger. Leave at least 24 pixels between neighbouring targets.",
    example: `/* Before: a 16px icon link */
.icon-link { padding: 0; }

/* After: at least 24x24px of tappable area */
.icon-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  min-height: 24px;
  padding: 4px;
}`,
  },

  "nested-interactive": {
    title: "Interactive controls are nested",
    what: "A button, link or other interactive control sits inside another interactive control (for example a <button> inside an <a>), which confuses keyboards and screen readers.",
    who: "Keyboard and screen reader users, who cannot reliably reach or activate the inner control.",
    fix: "Make the controls siblings instead of nesting them. For a clickable card, let one link cover the card and place secondary links outside that link.",
    example: `<!-- Before -->
<a href="/post/1">
  <h3>Design systems</h3>
  <button>Save</button>
</a>

<!-- After -->
<article>
  <h3><a href="/post/1">Design systems</a></h3>
  <button>Save</button>
</article>`,
  },

  "no-autoplay-audio": {
    title: "Audio plays automatically for too long",
    what: "Audio starts on its own and plays for more than three seconds without a way to pause, stop or mute it.",
    who: "Screen reader users, whose speech is drowned out, and people with cognitive disabilities.",
    fix: "Remove autoplay, keep it under three seconds, or add visible controls that let people stop or mute the audio.",
    example: `<!-- Before -->
<audio src="/audio/intro.mp3" autoplay></audio>

<!-- After -->
<audio src="/audio/intro.mp3" controls></audio>`,
  },

  tabindex: {
    title: "Element has a positive tabindex",
    what: "A positive tabindex (for example tabindex=\"3\") forces an element into a custom tab order that rarely matches the visual order.",
    who: "Keyboard users, who jump around the page in a confusing order.",
    fix: "Remove the positive tabindex and let the order of the HTML define the tab order. Use native <button> or <a href> elements, which are focusable anyway.",
    example: `<!-- Before -->
<input tabindex="2" name="email">
<input tabindex="1" name="name">

<!-- After: HTML order is the tab order -->
<input name="name">
<input name="email">`,
  },

  "aria-hidden-body": {
    title: "The whole page is hidden from assistive technology",
    what: "<body> has aria-hidden=\"true\", which hides the entire page from screen readers.",
    who: "Screen reader users, who hear nothing at all.",
    fix: "Remove aria-hidden from <body>. Hide only the specific decorative elements that should be skipped.",
    example: `<body>
  <!-- visible content -->
</body>`,
  },

  "duplicate-id": {
    title: "Duplicate id on the page",
    what: "More than one element uses the same id. Ids must be unique, because labels, anchors and scripts may target the wrong one.",
    who: "Screen reader users (labels and descriptions can break) and keyboard users following skip links.",
    fix: "Give each element a unique id. If a component repeats (cards, accordions), generate an id per instance.",
    example: `<!-- Before -->
<h2 id="title">Pricing</h2>
<h2 id="title">Contact</h2>

<!-- After -->
<h2 id="pricing-title">Pricing</h2>
<h2 id="contact-title">Contact</h2>`,
  },

  "duplicate-id-active": {
    title: "Duplicate id on an interactive element",
    what: "A focusable element (link, button or form field) shares its id with another element, so focus handling and labels may break.",
    who: "Keyboard and screen reader users.",
    fix: "Make the id unique, and update any label, aria-labelledby or href that refers to it.",
    example: `<button id="save-primary">Save</button>
<button id="save-draft">Save draft</button>`,
  },

  "link-in-text-block": {
    title: "Link is not distinguishable without colour",
    what: "A link inside a paragraph is marked out only by its colour, with no underline or other visual cue.",
    who: "People with colour blindness or low vision who cannot tell the link from the text around it.",
    fix: "Underline links inside body text, or give them another clear cue such as a border or bold weight in addition to colour.",
    example: `p a {
  text-decoration: underline;
  text-underline-offset: 0.15em;
}`,
  },

  "scrollable-region-focusable": {
    title: "Scrollable area cannot be reached by keyboard",
    what: "A region scrolls but has no focusable content, so keyboard users cannot reach it to scroll it with the arrow keys.",
    who: "Keyboard-only users, who cannot see content hidden below the fold of the scroll box.",
    fix: "Make the scrollable element focusable with tabindex=\"0\", give it role=\"region\" and an aria-label, or make sure it contains a focusable element.",
    example: `<div role="region" aria-label="Code example" tabindex="0" class="overflow-auto">
  <pre><code>…</code></pre>
</div>`,
  },

  "skip-link": {
    title: "Skip link target is missing",
    what: "A skip link points to a fragment (for example #main) that does not exist on the page, so the link goes nowhere.",
    who: "Keyboard and screen reader users trying to bypass navigation.",
    fix: "Add the matching id to the target element, and make it focusable so focus moves there.",
    example: `<a href="#main">Skip to main content</a>
…
<main id="main" tabindex="-1">
  <h1>Page heading</h1>
</main>`,
  },

  "page-has-heading-one": {
    title: "Page has no level-one heading",
    what: "There is no <h1> on the page, so screen reader users have no quick way to find the main topic.",
    who: "Screen reader users who navigate by headings.",
    fix: "Add one <h1> that names the page. If the design truly has no room for it, make it visually hidden rather than removing it.",
  },

  "empty-heading": {
    title: "Heading is empty",
    what: "A heading element (<h1> to <h6>) contains no text and no image with alt text.",
    who: "Screen reader users, who hear \"heading\" with nothing after it.",
    fix: "Add text to the heading, or remove the heading element if it is only there for spacing.",
    example: `<!-- Before: heading used for spacing -->
<h3>&nbsp;</h3>

<!-- After: spacing belongs in CSS -->
<div class="mt-8">…</div>`,
  },

  "empty-table-header": {
    title: "Table header is empty",
    what: "A <th> has no text, so the cells under it have no announced header.",
    who: "Screen reader users navigating the table.",
    fix: "Add text to the header, or change it to a <td> if it is not really a header. Use visually hidden text if the design hides the label.",
  },
};

/**
 * Look up an explanation by axe rule id.
 * Uses an own-property check so ids like "constructor" or "__proto__" cannot
 * match anything on Object.prototype.
 */
export function lookupExplanation(ruleId: string): Explanation | undefined {
  return Object.prototype.hasOwnProperty.call(EXPLANATIONS, ruleId)
    ? EXPLANATIONS[ruleId]
    : undefined;
}
