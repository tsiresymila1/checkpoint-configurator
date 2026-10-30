export default function CpgBrand({ inverse = false }: { inverse?: boolean }) {
  return (
    <span className={`cpg-brand ${inverse ? "cpg-brand--inverse" : ""}`}>
      <span className="cpg-symbol" aria-hidden="true">
        <img
          src={
            inverse ? "/brand/cpg-symbol-white.png" : "/brand/cpg-symbol.jpg"
          }
          alt=""
          width="800"
          height="600"
        />
      </span>
      <span className="cpg-wordmark">
        CPG <span>Studio</span>
      </span>
    </span>
  );
}
