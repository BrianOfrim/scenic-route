# Perspective posters

## Beta implementation

In the composer, switch from **Map** to **Perspective**. The terrain and poster preview occupy the main map area. Camera and design controls use the sidebar on desktop and the resizable editor sheet on mobile. Switching views keeps the draft for the same crop. Changing the crop starts a new camera view. Choose Hero, Dramatic or Overview, or move the camera manually. Choose styles and text while the camera stays interactive. **Generate** captures the current view once for all selected styles. Each selected style uses one poster from the monthly allowance. In the gallery, open the poster and use the edit action to return to the same composer, compare the reference, adjust the finish and save a new copy. A new camera capture or style requires another generation.

The beta is available locally by default. Set `PERSPECTIVE_POSTERS=false` to disable new captures. Production requires `PERSPECTIVE_POSTERS=true` on the API and worker. Complete the rollout checks below before enabling it. Existing owners can still save finish changes with generation disabled.

Version 1 uses a 1536 px long edge. The activity endpoint expands editor crop indices to filtered GPS coordinates and preserves segment gaps. The worker checks the crop revision and image dimensions before calling the configured image model. Private references 1–3 hold the unmarked Alpine JPEG, transparent GPS pass and generated PNG. Only reference 1 goes to the provider. The final PNG and thumbnail include the selected line and text. The beta camera panel temporarily omits source credits. Review attribution before public rollout.

## Product scope

The existing [one-tap workflow](default-workflow.md) stays unchanged.

## What someone can make

In **Customize**, choose **Map** or **Perspective**. Perspective uses a tilted view of the selected activity on real terrain. Show the route in the first preview automatically. Keep the lab as a development tool.

1. **Choose a view.** Start with the best full-route composition for the selected aspect ratio. Offer two distinct alternatives and an optional manual camera. Default to ghosted sections behind ridges. Let users change visibility in advanced controls. Show a warning for clipped track or substantial occlusion before generation.
2. **Choose an art style.** Every style uses the same Alpine reference, an oblique view of aerial imagery draped over elevation data. Users choose the look of the artwork without selecting a renderer. Show the generation cost and what gets sent before the user submits.
3. **Generate once.** Show progress in the existing gallery. Keep the artwork, GPS line and typography separate. Upload the capture once and queue one poster for each selected style.
4. **Finish the poster.** Show the three curated route treatments for the chosen style, original yellow, custom colour and a hide toggle. Make title, stats and placement editable. Default to a clear area away from the projected track. Preview changes immediately and save them to the poster.
5. **Reopen, download or share.** Match the latest saved composition across thumbnails, detail view, PNG, sharing and ZIP. Changing the camera, crop, terrain height or art style creates a new background and preserves the previous version. Colour and text edits never invoke the image model.

Keep the seven AI presets in ranked order — Ghibli, Animal Crossing, 1930s WPA, AI Diorama, Cut Paper, Paper Relief and Architectural Illustration. Use Ghibli as the initial beta default. Keep technical prompts, debug overlays, exhaustive camera scouting and asset controls in the lab.

## Build sequence

### 1. Prove one complete poster

- Put Perspective behind a feature flag. Extract the Alpine renderer from the development-only route catalog. Feed it the selected activity's filtered, cropped coordinates and segment breaks. Keep local GPX files, sample-specific assets and procedural Diorama in the lab. Skip building footprints, vegetation masks and 3D scenery assets in production.
- Start with one automatic Alpine camera, one supported portrait format and Ghibli. Use the same camera and dimensions for the route-free terrain image and transparent GPS layer. Preserve the full projected track and all segment gaps.
- Submit the capture through the normal authenticated generation queue. The lab endpoint is development-only and returns an image directly. Reuse its prompt logic alongside existing ownership, quota, retry, storage and publication handling. Send only the terrain reference and art direction to the image provider. The terrain itself can reveal a location.
- Save a versioned setup, background, transparent route layer and final composite. Include activity revision, crop, camera pose and target, projection, aspect ratio, terrain height, visibility, style and model version, route treatment, text and source provenance. Keep private assets account-scoped. Publish only the final image to share links.
- Accept when a user can close the tab after submission, reopen the completed poster, change the line colour and download it without a second generation or charge.

### 2. Expand the editor

- Add the three camera choices, manual adjustment, seven styles and supported portrait, square and landscape formats. Recompute framing before capture when the format changes. Keep preview and generation framing identical.
- Reuse the existing route treatments and the poster editor's typography controls. Use the projected GPS mask for title clearance. Build a shared composition path for live previews and saved exports. Keep the route mask independent of the preview colour so future palettes do not break saved posters.
- Compare provider output with the reference. The projected GPS line stays exact, but generated streets and shorelines can shift. Offer an original-view comparison and flag unacceptable drift in beta review.
- Reuse the saved Alpine capture when changing only the art style. AI Diorama uses a miniature landscape prompt with that same capture.

### 3. Validate before public rollout

- Review imagery, elevation and vector data permissions for provider input, storage, sharing, print and attribution against the [licensing review](licensing-review.md). Confirm whether separate credits are sufficient for each source. Check public preset naming and privacy disclosures. Use approved sources for public exports.
- Test Big Beehive, Rideau Canal, Cabot Trail and Camrose plus unseen short, long, flat, coastal, mountainous, multi-segment and privacy-trimmed activities. Keep personal routes out of public fixtures. Check dense tracks, zero-area tracks, missing tiles and unsupported geography.
- Measure time to first preview, memory, generation failures, cost per completed poster and completion rate on mobile and desktop. Lazy-load 3D code. If WebGL or required tiles fail, offer retry or return to Map with edits intact before charging.
- Verify interrupted uploads, repeat submissions, account isolation, deletion, saved edits, shared artwork and ZIP parity. Check actual print quality at the intended physical sizes. The lab currently captures a 1536-pixel long edge.
- Release to a small beta first. Expand once the team has reviewed geographic drift, route legibility, print samples and failure rates.

## First decisions to validate in beta

- Does the automatic view usually work without manual camera adjustment?
- Which styles best preserve the alignment of the route with visible roads, trails and shorelines?
- Is browser capture reliable on target phones, or is a server renderer justified?
- Which formats and physical print sizes meet the quality bar at acceptable cost?
