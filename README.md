# Shopee Video Grabber — Vercel starter

A mobile-friendly web app where you paste a Shopee product/video URL, attempt to extract public video media links and product details, preview/open any extracted video, and create an editable caption with hashtags.

## Important limitation

Shopee does not consistently expose product videos in the public HTML response. This project scans the public page HTML and embedded structured data for Shopee-hosted MP4 links. It does **not** log into Shopee, bypass access controls, or guarantee extraction from every product/reel. If Shopee only loads the video inside its app or behind a session, the app will explain that it could not find a public video URL. The app also accepts a direct Shopee CDN video URL when you have one. Philippine Shopee app video-share short links such as `https://ph.shp.ee/...` are accepted: the server follows their redirects to Shopee Video share pages (typically `sv.shopee.ph/share-video/...`) before scanning the resulting page for media URLs. The short-link redirect can be resolved even when Shopee does not expose the underlying MP4 in its public HTML; in that case the app reports that the reel was recognized but its media URL was not publicly available.

The generated caption is a local template based on the product title/description. It is not an official Shopee caption and does not use an AI API. Edit it before posting.

## Deploy to Vercel

1. Extract this ZIP.
2. Create a new GitHub repository and upload the project files.
3. In Vercel, choose **Add New → Project**, import that repository, and deploy. Framework preset should be Next.js; build command and output settings can remain default.
4. (Recommended) In Vercel → Project → Settings → Environment Variables, add `APP_PASSWORD` with a strong password. Redeploy after adding it. This enables a simple private password gate. If you leave it unset, anyone with the URL can use the app.
5. Open the Vercel URL on your phone or computer. No local server or laptop needs to stay on.

## Run locally for testing

Requires Node.js 20.9+.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## How the download action works

The app redirects your browser to the original Shopee CDN video URL rather than proxying the video through a Vercel Function. This avoids sending large video files through Vercel's request/response payload limits. Depending on the phone/browser and CDN headers, the video may open in a player rather than save automatically. On iPhone, use the player’s Share menu and choose Save Video when available.

## Notes

- The app does not store a video library or retain pasted links; each extraction is processed on request.
- It does not download private, restricted, DRM-protected, or inaccessible content.
- Only HTTPS Shopee and Shopee CDN hosts are accepted by the extractor/download redirect.
- Vercel hosting is suitable for the website/API, but not a guarantee that Shopee's own systems will return video data to server-side requests.
