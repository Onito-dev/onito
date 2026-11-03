import Image from 'next/image';
import styles from './OnitoLogo.module.css';

/** The playful O is the primary mark; the full wordmark is reserved for signatures. */
export function OnitoLogo({
  variant = 'mark',
  size = 48,
  decorative = false,
  className = '',
}: {
  variant?: 'mark' | 'wordmark';
  size?: number;
  decorative?: boolean;
  className?: string;
}) {
  const ratio = variant === 'mark' ? 4 / 3 : 2.4;
  return (
    <span className={`${styles.logo} ${className}`} style={{ width: size * ratio, height: size }}>
      <Image
        src={`/brand/onito-${variant}.png`}
        alt={decorative ? '' : 'اونیتو'}
        aria-hidden={decorative || undefined}
        width={Math.round(size * ratio * 2)}
        height={size * 2}
        sizes={`${Math.round(size * ratio)}px`}
        loading="eager"
        draggable={false}
        className={styles.image}
      />
    </span>
  );
}
