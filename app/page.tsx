'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';

type Result = { inputUrl: string; finalUrl: string; title: string; description: string; imageUrl: string; videoUrls: string[]; note: string };

const stopWords = new Set(['with','from','this','that','your','the','and','for','new','best','original','official','ready','stock','sale','free','shipping','shopee','product','item','pcs','piece','set','pack','in','of','to','a','an','is','on','by','at','or','plus','mini']);
function makeCaption(title: string, description: string) {
  const name = title.trim() || 'this Shopee find';
  const detail = description.trim().split(/[.!?\n]/).map(s => s.trim()).find(s => s.length > 18 && s.length < 150);
  const caption = `✨ ${name}\n\n${detail ? `${detail}\n\n` : ''}A useful find worth checking out! 🛒\nTap the product link to see the details and current price.\n\n#ShopeeFinds #ShopeePH #BudolFinds #SulitFinds #ProductFinds`;
  const words = name.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !stopWords.has(w));
  const tags = [...new Set(words)].slice(0, 4).map(w => '#' + w.replace(/[^a-z0-9]/g, ''));
  return caption.replace('#ProductFinds', [...tags, '#ProductFinds'].join(' '));
}

export default function Home() {
  const [url, setUrl] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [caption, setCaption] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [copied, setCopied] = useState('');
  const [convertingIndex, setConvertingIndex] = useState<number | null>(null);
  const [conversionProgress, setConversionProgress] = useState(0);
  const [conversionMessage, setConversionMessage] = useState('');
  const [conversionResultIndex, setConversionResultIndex] = useState<number | null>(null);

  useEffect(() => {
    fetch('/api/auth').then(r => r.json()).then(d => { setAuthRequired(d.protected); setAuthenticated(d.authenticated); }).catch(() => {});
  }, []);

  const hashtags = useMemo(() => caption.split(/\s+/).filter((x: string) => x.startsWith('#')).join(' '), [caption]);

  async function unlock(e: FormEvent) {
    e.preventDefault(); setAuthError('');
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    const data = await response.json();
    if (!response.ok) { setAuthError(data.error || 'Could not unlock.'); return; }
    setAuthenticated(true);
  }

  async function extract(e: FormEvent) {
    e.preventDefault(); setError(''); setResult(null); setLoading(true); setCopied('');
    try {
      const response = await fetch('/api/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not extract this Shopee link.');
      setResult(data); setTitle(data.title || ''); setDescription(data.description || '');
      setCaption(makeCaption(data.title || '', data.description || ''));
    } catch (err) { setError(err instanceof Error ? err.message : 'Something went wrong.'); }
    finally { setLoading(false); }
  }

  async function copy(label: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(label); window.setTimeout(() => setCopied(''), 1800); }
    catch { setError('Clipboard access was blocked by your browser. Select the text and copy it manually.'); }
  }

  async function convertTo720p(sourceUrl: string, index: number) {
    if (typeof window === 'undefined' || !('MediaRecorder' in window)) {
      setError('This browser does not support in-app video conversion. Try an updated version of Chrome, Edge, or Safari.');
      return;
    }
    const VideoElement = document.createElement('video');
    let recorder: MediaRecorder | null = null;
    let canvasStream: MediaStream | null = null;
    let mediaStream: MediaStream | null = null;
    let animationFrame = 0;
    setError('');
    setConversionMessage('Preparing video…');
    setConversionResultIndex(null);
    setConversionProgress(0);
    setConvertingIndex(index);

    try {
      VideoElement.preload = 'auto';
      VideoElement.playsInline = true;
      VideoElement.muted = false;
      VideoElement.volume = 0;
      VideoElement.style.position = 'fixed';
      VideoElement.style.left = '-10000px';
      VideoElement.style.top = '0';
      document.body.appendChild(VideoElement);
      VideoElement.src = `/api/stream?url=${encodeURIComponent(sourceUrl)}`;

      await new Promise<void>((resolve, reject) => {
        VideoElement.onloadedmetadata = () => resolve();
        VideoElement.onerror = () => reject(new Error('Could not load this video for conversion. The video host may block streaming or the link may have expired.'));
      });

      const originalWidth = VideoElement.videoWidth;
      const originalHeight = VideoElement.videoHeight;
      if (!originalWidth || !originalHeight) throw new Error('The video dimensions could not be read.');
      const scale = Math.min(1280 / originalWidth, 720 / originalHeight, 1);
      const outputWidth = Math.max(2, Math.floor((originalWidth * scale) / 2) * 2);
      const outputHeight = Math.max(2, Math.floor((originalHeight * scale) / 2) * 2);
      const canvas = document.createElement('canvas');
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser could not start the video converter.');
      canvasStream = canvas.captureStream(30);
      const captureVideo = VideoElement as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream };
      mediaStream = captureVideo.captureStream?.() || captureVideo.mozCaptureStream?.() || null;
      const tracks = [...canvasStream.getVideoTracks(), ...(mediaStream?.getAudioTracks() || [])];
      const combinedStream = new MediaStream(tracks);

      const mimeCandidates = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm'
      ];
      const mimeType = mimeCandidates.find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('This browser cannot encode a downloadable MP4 or WebM video. Try Chrome or a recent Safari version.');

      const chunks: BlobPart[] = [];
      recorder = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 3_500_000 });
      recorder.ondataavailable = event => { if (event.data.size > 0) chunks.push(event.data); };
      const finished = new Promise<Blob>((resolve, reject) => {
        if (!recorder) return reject(new Error('Video recorder could not start.'));
        recorder.onerror = () => reject(new Error('The browser encountered an error while converting the video.'));
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      const drawFrame = () => {
        if (VideoElement.ended || VideoElement.paused) return;
        context.drawImage(VideoElement, 0, 0, outputWidth, outputHeight);
        animationFrame = window.requestAnimationFrame(drawFrame);
      };
      VideoElement.ontimeupdate = () => {
        if (VideoElement.duration > 0) setConversionProgress(Math.min(99, Math.round((VideoElement.currentTime / VideoElement.duration) * 100)));
      };
      recorder.start(1000);
      await VideoElement.play();
      drawFrame();
      await new Promise<void>((resolve, reject) => {
        VideoElement.onended = () => resolve();
        VideoElement.onerror = () => reject(new Error('The video stopped before conversion finished.'));
      });
      if (recorder.state !== 'inactive') recorder.stop();
      const blob = await finished;
      if (!blob.size) throw new Error('The converted video was empty. Please try another video.');
      const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = `shopee-video-720p.${extension}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);
      setConversionProgress(100);
      setConversionMessage(`720p conversion complete (${extension.toUpperCase()}). Saved from this browser.`);
      setConversionResultIndex(index);
    } catch (err) {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      setConversionMessage('');
      setError(err instanceof Error ? err.message : 'Could not convert this video.');
    } finally {
      window.cancelAnimationFrame(animationFrame);
      canvasStream?.getTracks().forEach(track => track.stop());
      mediaStream?.getTracks().forEach(track => track.stop());
      VideoElement.pause();
      VideoElement.removeAttribute('src');
      VideoElement.load();
      VideoElement.remove();
      setConvertingIndex(null);
    }
  }

  if (authRequired && !authenticated) return <main className="auth-shell"><form className="auth-card" onSubmit={unlock}><div className="brand-mark">S</div><p className="eyebrow">PRIVATE WORKSPACE</p><h1>Welcome back.</h1><p className="muted">Enter your app password to use your Shopee video workspace.</p><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="App password" autoComplete="current-password" required /><button className="primary" type="submit">Unlock Fetchr</button>{authError && <p className="error">{authError}</p>}</form></main>;

  return <main className="shell">
    <header className="topbar"><div className="brand"><div className="brand-mark">S</div><span>SHOPEE VIDEO GRABBER</span></div><span className="status"><i /> READY TO USE</span></header>
    <section className="hero"><div className="eyebrow">YOUR SHOPEE CONTENT WORKSPACE</div><h1>Paste a link.<br /><em>Get the video.</em></h1><p className="hero-copy">Find a product video, preview it, then copy a ready-to-use caption and hashtags.</p>
      <form className="link-form" onSubmit={extract}><label htmlFor="shopee-url">SHOPEE PRODUCT OR VIDEO LINK</label><div className="input-row"><input id="shopee-url" type="url" inputMode="url" placeholder="https://shopee.ph/..." value={url} onChange={e => setUrl(e.target.value)} required /><button className="primary" type="submit" disabled={loading}>{loading ? <><span className="spinner"/> Finding…</> : <>Find video <span>↗</span></>}</button></div><p className="hint">Paste a Shopee product page, video/reel page, or a direct Shopee CDN video URL.</p></form>
      {error && <div className="error-panel">{error}</div>}
    </section>

    {result && <section className="workspace">
      <div className="section-heading"><div><div className="eyebrow">EXTRACTION RESULT</div><h2>Your content</h2></div><span className="count-pill">{result.videoUrls.length} VIDEO{result.videoUrls.length === 1 ? '' : 'S'} FOUND</span></div>
      {result.videoUrls.length > 0 ? <div className="video-grid">{result.videoUrls.map((video, i) => <article className="video-card" key={video}><div className="video-frame"><video src={video} controls playsInline preload="metadata" /><span className="video-number">VIDEO {String(i + 1).padStart(2, '0')}</span></div><div className="video-actions"><a className="download-button" href={`/api/download?url=${encodeURIComponent(video)}`} download>↓ Download original</a><button className="convert-button" onClick={() => convertTo720p(video, i)} disabled={convertingIndex !== null}>{convertingIndex === i ? `Converting ${conversionProgress}%` : 'Convert & download 720p'}</button><button className="copy-link" onClick={() => copy(`video-${i}`, video)}>{copied === `video-${i}` ? 'Copied!' : 'Copy video URL'}</button></div>{convertingIndex === i && <div className="conversion-progress"><div style={{ width: `${conversionProgress}%` }} /></div>}{conversionMessage && conversionResultIndex === i && convertingIndex === null && <p className="conversion-message">{conversionMessage}</p>}<p className="video-note">720p conversion runs in your browser. It keeps the original proportions and downloads as MP4 when supported, otherwise WebM. Keep this page open until conversion finishes.</p></article>)}</div> : <div className="empty-video"><div className="empty-icon">◌</div><h3>No video link was exposed</h3><p>{result.note}</p><p className="small-note">Shopee may load its videos only inside the app or after login. This tool cannot bypass private, restricted, or unavailable content.</p></div>}
      <div className="product-caption-grid"><section className="panel product-panel"><div className="panel-top"><div><div className="eyebrow">PRODUCT DETAILS</div><h3>Product info</h3></div>{result.imageUrl && <img className="product-thumb" src={result.imageUrl} alt="Product" />}</div><label>PRODUCT TITLE</label><input value={title} onChange={e => setTitle(e.target.value)} /><label>DESCRIPTION / KEY DETAILS</label><textarea rows={5} value={description} onChange={e => { setDescription(e.target.value); setCaption(makeCaption(title, e.target.value)); }} placeholder="Add a product detail to personalize the caption…" /><a className="source-link" href={result.finalUrl} target="_blank" rel="noreferrer">Open original Shopee page ↗</a></section>
      <section className="panel caption-panel"><div className="panel-top"><div><div className="eyebrow">COPY-READY TEXT</div><h3>Caption + hashtags</h3></div><button className="copy-button" onClick={() => copy('caption', caption)}>{copied === 'caption' ? '✓ Copied' : 'Copy caption'}</button></div><textarea className="caption-text" rows={12} value={caption} onChange={e => setCaption(e.target.value)} /><div className="tag-row"><span>EDITED PRODUCT INFO?</span><button onClick={() => setCaption(makeCaption(title, description))}>Refresh caption</button></div><div className="tag-row"><span>HASHTAGS INCLUDED</span><button onClick={() => copy('hashtags', hashtags)}>{copied === 'hashtags' ? 'Copied!' : 'Copy hashtags only'}</button></div><p className="disclaimer">Caption is a suggested promotional draft based on the product details we could read. Review prices, claims and hashtags before posting.</p></section></div>
      <div className="result-note">{result.note}</div>
    </section>}

    <footer><span>Made for quick Shopee product content prep.</span><span>Links and captions are processed on request; this starter does not keep a download library.</span></footer>
  </main>;
}
