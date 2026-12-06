// The home page's print behind the /check screens, fixed while the page scrolls (the night version in the dark theme).
// Art: Katsushika Hokusai, Under the Wave off Kanagawa, ca. 1830-32, The Met (JP1847), public domain; credited in the footer.
export default function WaveBackdrop() {
  return (
    <div className="wave-backdrop" aria-hidden="true">
      <picture>
        <source type="image/webp" srcSet="/art/great-wave-900.webp 900w, /art/great-wave-1600.webp 1600w, /art/great-wave-2400.webp 2400w" sizes="100vw" />
        <img src="/art/great-wave-1600.webp" alt="" decoding="async" />
      </picture>
      <div className="hero-grain" />
    </div>
  );
}
