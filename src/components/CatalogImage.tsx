'use client';

import Image from 'next/image';
import { useState, type ImgHTMLAttributes } from 'react';

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & { src?: string; alt: string };

/** Resize uploaded artwork for each slot; keep other providers working unchanged. */
export function CatalogImage({ src, alt, width = 800, height = 600, srcSet: _srcSet, ...props }: Props) {
  const [failedSource, setFailedSource] = useState<string>();
  const source = !src || failedSource === src ? '/placeholder-game.svg' : src;
  const onError: ImgHTMLAttributes<HTMLImageElement>['onError'] = event => {
    props.onError?.(event);
    if (src && failedSource !== src) setFailedSource(src);
  };
  let optimize = source.startsWith('/') && !source.startsWith('//') && !source.endsWith('.svg');
  try {
    const url = new URL(source);
    optimize = url.protocol === 'https:' && (url.hostname === 'images.unsplash.com' ||
      (url.hostname === 'api.onito.ir' && url.pathname.startsWith('/api/v1/uploads/')) ||
      (url.hostname === 'onito.ir' && url.pathname.startsWith('/wp-content/')));
  } catch { /* Relative public images use the local optimizer. */ }
  if (!optimize) return <img {...props} onError={onError} src={source} alt={alt} width={width} height={height} />;
  return <Image {...props} onError={onError} loading={props.fetchPriority === 'high' ? 'eager' : props.loading} src={source} alt={alt} width={Number(width)} height={Number(height)} sizes={props.sizes || (Number(width) <= 200 ? `${width}px` : '(max-width: 640px) 100vw, 800px')} />;
}
