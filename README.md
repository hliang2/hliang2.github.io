# Hao Liang

[Personal research website](https://hliang2.github.io/) · [Publications](https://hliang2.github.io/publications.html)

The site runs as static HTML, CSS and JavaScript on GitHub Pages. For a local preview, run `npx --yes http-server . -c-1` in this directory. Open the HTTP address the server prints. Video seeking needs a server with byte range support.

## Editing the site

- `index.html` contains the introduction, three research demos, biography, teaching and service. Keep the header and footer links in sync with `publications.html`.
- `publications.html` groups papers by year. Each article has a permanent ID, research topics and search keywords. When adding a paper, update the initial count and provide a figure or a video with a poster in `assets/publications/`.
- `assets/site.css` and `assets/site.js` are shared across both pages. The research demos use `home.css` and `work.js`. Publication filters and the figure viewer use `papers.css` and `papers.js`.
- `assets/CV.pdf` is the linked CV. The locally hosted Inter and IBM Plex Mono fonts include their licenses in `assets/fonts/`.

## Interactive graphics

The homepage portrait is a stylized depth rendering of `assets/avatar.jpg`. Its 400 × 400 depth field in `portrait.bin` uses monocular depth estimated with MoGe-2 and a foreground mask from U²-Net. If the source photo changes, rebuild the matching depth field and update the static render in `points.webp` and the link preview in `cover.jpg`.

The Carousel viewer uses a Gaussian reconstruction fitted to generated views of Jean-Auguste-Dominique Ingres’s *Madame Moitessier* (1851), National Gallery of Art. The browser loads `viewer.js` and the compact scene `moitessier.bin` on demand. Browsers without WebGL 2 can still display the portrait and play the generated video.

## Janus

[Janus](https://hliang2.github.io/janus.html) shows how three different images can emerge from one set of 60,000 fixed points. The homepage loads the portrait example only when a visitor activates Try Janus.

- Each file in `assets/janus/*.xyz` is a packed binary sequence of XYZ triples. Each coordinate is a little-endian signed 16-bit integer divided by 60,000. Positive Y points down internally. PLY export flips Y to the usual upward direction and writes 32-bit floating-point positions.
- `cloud.js` accumulates the orthographic projections into a density buffer and applies the same blue color scale at every angle. For yaw θ the horizontal coordinate is x cos θ + z sin θ. The targets use yaw angles of 0°, 60° and 120° with zero pitch. Curated examples were fitted offline by optimizing point locations against the three images across multiple resolutions.
- `fit.js` runs a smaller multiscale optimizer in a web worker for custom text and images. Only coordinates go back to the renderer. Inputs stay in the browser and are discarded on reload.
- Rotation about a vertical axis preserves the amount of ink in each horizontal row. Targets with quite different brightness distributions can leave bands, especially when combining text and photos.
