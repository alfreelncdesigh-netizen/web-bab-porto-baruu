import type { CosmosPosterComposition } from '../../api/_lib/cosmosService';

interface CosmosPosterArtworkProps {
  composition: CosmosPosterComposition;
  className?: string;
}

export default function CosmosPosterArtwork({
  composition,
  className = '',
}: CosmosPosterArtworkProps) {
  const { variant, bgHex, fgHex, accentHex, mutedHex, headline, sublabel, yearTag } =
    composition;

  return (
    <svg
      viewBox="0 0 300 400"
      xmlns="http://www.w3.org/2000/svg"
      className={`w-full h-full block select-none ${className}`}
      role="img"
      aria-label={`${headline} — ${sublabel}`}
    >
      <rect width="300" height="400" fill={bgHex} />

      {variant === 'swiss-grid' && (
        <>
          <g stroke={fgHex} strokeOpacity="0.16" strokeWidth="1">
            <line x1="24" y1="24" x2="276" y2="24" />
            <line x1="24" y1="88" x2="276" y2="88" />
            <line x1="24" y1="268" x2="276" y2="268" />
            <line x1="24" y1="376" x2="276" y2="376" />
            <line x1="108" y1="24" x2="108" y2="376" />
            <line x1="192" y1="24" x2="192" y2="376" />
          </g>
          <rect x="24" y="102" width="168" height="152" fill={accentHex} />
          <circle cx="234" cy="178" r="42" fill={fgHex} fillOpacity="0.92" />
          <text
            x="24"
            y="68"
            fill={fgHex}
            fontSize="21"
            fontWeight="700"
            letterSpacing="-0.5"
            fontFamily="Outfit, sans-serif"
          >
            {headline}
          </text>
          <text
            x="24"
            y="300"
            fill={mutedHex}
            fontSize="9"
            fontWeight="600"
            letterSpacing="1.8"
            fontFamily="monospace"
          >
            {sublabel}
          </text>
          <text
            x="276"
            y="364"
            textAnchor="end"
            fill={fgHex}
            fontSize="11"
            fontWeight="700"
            fontFamily="monospace"
          >
            {yearTag}
          </text>
        </>
      )}

      {variant === 'bauhaus-circle' && (
        <>
          <circle cx="150" cy="175" r="96" fill={accentHex} />
          <circle cx="150" cy="175" r="46" fill={bgHex} />
          <rect x="28" y="294" width="244" height="1.5" fill={fgHex} fillOpacity="0.25" />
          <text
            x="28"
            y="46"
            fill={mutedHex}
            fontSize="9"
            fontWeight="600"
            letterSpacing="2"
            fontFamily="monospace"
          >
            {sublabel}
          </text>
          <text
            x="28"
            y="334"
            fill={fgHex}
            fontSize="26"
            fontWeight="800"
            letterSpacing="-0.8"
            fontFamily="Outfit, sans-serif"
          >
            {headline}
          </text>
          <text
            x="272"
            y="370"
            textAnchor="end"
            fill={accentHex}
            fontSize="12"
            fontWeight="700"
            fontFamily="monospace"
          >
            {yearTag}
          </text>
        </>
      )}

      {variant === 'editorial-column' && (
        <>
          <line x1="28" y1="62" x2="272" y2="62" stroke={fgHex} strokeOpacity="0.3" strokeWidth="1" />
          <text
            x="28"
            y="44"
            fill={mutedHex}
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="2"
            fontFamily="monospace"
          >
            {sublabel}
          </text>
          <text
            x="28"
            y="108"
            fill={fgHex}
            fontSize="25"
            fontWeight="700"
            letterSpacing="-0.5"
            fontFamily="Outfit, sans-serif"
          >
            {headline}
          </text>
          <rect x="28" y="132" width="114" height="196" fill={accentHex} fillOpacity="0.9" />
          <rect x="156" y="132" width="116" height="88" fill={fgHex} fillOpacity="0.14" />
          <line x1="156" y1="238" x2="272" y2="238" stroke={fgHex} strokeOpacity="0.35" />
          <line x1="156" y1="256" x2="256" y2="256" stroke={fgHex} strokeOpacity="0.25" />
          <line x1="156" y1="274" x2="232" y2="274" stroke={fgHex} strokeOpacity="0.2" />
          <text
            x="272"
            y="368"
            textAnchor="end"
            fill={fgHex}
            fontSize="10"
            fontWeight="700"
            letterSpacing="1.6"
            fontFamily="monospace"
          >
            {yearTag}
          </text>
        </>
      )}

      {variant === 'monolith-type' && (
        <>
          <text
            x="24"
            y="210"
            fill={fgHex}
            fontSize="148"
            fontWeight="800"
            letterSpacing="-6"
            fontFamily="Outfit, sans-serif"
          >
            {headline}
          </text>
          <rect x="28" y="242" width="244" height="4" fill={accentHex} />
          <text
            x="28"
            y="272"
            fill={mutedHex}
            fontSize="10"
            fontWeight="600"
            letterSpacing="1.8"
            fontFamily="monospace"
          >
            {sublabel}
          </text>
          <rect x="28" y="308" width="60" height="60" fill={accentHex} />
          <rect x="98" y="308" width="60" height="60" fill={fgHex} fillOpacity="0.16" />
          <text
            x="272"
            y="366"
            textAnchor="end"
            fill={fgHex}
            fontSize="11"
            fontWeight="700"
            fontFamily="monospace"
          >
            {yearTag}
          </text>
        </>
      )}

      {variant === 'kinetic-stripes' && (
        <>
          <g fill={accentHex}>
            <rect x="28" y="34" width="244" height="18" />
            <rect x="28" y="64" width="200" height="18" />
            <rect x="28" y="94" width="156" height="18" />
            <rect x="28" y="124" width="244" height="18" />
          </g>
          <text
            x="28"
            y="214"
            fill={fgHex}
            fontSize="28"
            fontWeight="800"
            letterSpacing="-1"
            fontFamily="Outfit, sans-serif"
          >
            {headline}
          </text>
          <line x1="28" y1="234" x2="272" y2="234" stroke={fgHex} strokeOpacity="0.3" strokeWidth="1" />
          <text
            x="28"
            y="260"
            fill={mutedHex}
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="1.6"
            fontFamily="monospace"
          >
            {sublabel}
          </text>
          <text
            x="28"
            y="368"
            fill={fgHex}
            fontSize="42"
            fontWeight="800"
            fontFamily="monospace"
          >
            {yearTag}
          </text>
        </>
      )}

      {variant === 'architectural-frame' && (
        <>
          <rect
            x="28"
            y="28"
            width="244"
            height="344"
            fill="none"
            stroke={fgHex}
            strokeOpacity="0.28"
            strokeWidth="1"
          />
          <rect x="46" y="72" width="208" height="202" fill={accentHex} />
          <path d="M100 274 A50 50 0 0 1 200 274 Z" fill={bgHex} />
          <text
            x="46"
            y="55"
            fill={mutedHex}
            fontSize="9"
            fontWeight="600"
            letterSpacing="1.6"
            fontFamily="monospace"
          >
            {sublabel}
          </text>
          <text
            x="46"
            y="316"
            fill={fgHex}
            fontSize="23"
            fontWeight="700"
            letterSpacing="-0.5"
            fontFamily="Outfit, sans-serif"
          >
            {headline}
          </text>
          <text
            x="254"
            y="354"
            textAnchor="end"
            fill={fgHex}
            fontSize="10"
            fontWeight="700"
            fontFamily="monospace"
          >
            {yearTag}
          </text>
        </>
      )}

      {variant === 'duotone-arc' && (
        <>
          <path d="M28 240 C28 112 272 112 272 240 L272 308 L28 308 Z" fill={accentHex} />
          <circle cx="150" cy="184" r="34" fill={bgHex} />
          <text
            x="28"
            y="54"
            fill={fgHex}
            fontSize="25"
            fontWeight="800"
            letterSpacing="-0.6"
            fontFamily="Outfit, sans-serif"
          >
            {headline}
          </text>
          <text
            x="28"
            y="78"
            fill={mutedHex}
            fontSize="9"
            fontWeight="600"
            letterSpacing="1.8"
            fontFamily="monospace"
          >
            {sublabel}
          </text>
          <text
            x="272"
            y="366"
            textAnchor="end"
            fill={fgHex}
            fontSize="10"
            fontWeight="700"
            fontFamily="monospace"
          >
            {yearTag}
          </text>
        </>
      )}

      {variant === 'minimal-index' && (
        <>
          <line x1="28" y1="42" x2="272" y2="42" stroke={fgHex} strokeOpacity="0.22" />
          <text
            x="28"
            y="32"
            fill={mutedHex}
            fontSize="8.5"
            fontWeight="600"
            letterSpacing="1.8"
            fontFamily="monospace"
          >
            {sublabel}
          </text>
          <text
            x="272"
            y="32"
            textAnchor="end"
            fill={fgHex}
            fontSize="8.5"
            fontWeight="700"
            fontFamily="monospace"
          >
            {yearTag}
          </text>
          <rect x="64" y="96" width="172" height="172" fill={accentHex} fillOpacity="0.2" />
          <rect x="92" y="124" width="116" height="116" fill={fgHex} fillOpacity="0.9" />
          <circle cx="150" cy="182" r="24" fill={bgHex} />
          <line x1="28" y1="318" x2="272" y2="318" stroke={fgHex} strokeOpacity="0.22" />
          <text
            x="28"
            y="354"
            fill={fgHex}
            fontSize="24"
            fontWeight="700"
            letterSpacing="-0.6"
            fontFamily="Outfit, sans-serif"
          >
            {headline}
          </text>
        </>
      )}
    </svg>
  );
}
