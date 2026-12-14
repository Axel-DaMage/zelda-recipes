import { useState } from "react";

export function ItemIcon({
  icon,
  game,
  alt,
  thumb,
}: {
  icon?: string;
  game: string;
  alt: string;
  thumb?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!icon || failed) {
    return <div className="icon-fallback">{alt.charAt(0).toUpperCase()}</div>;
  }
  return (
    <img
      src={`${import.meta.env.BASE_URL}icons/${game}/${thumb ? "thumbs/" : ""}${icon}`}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
