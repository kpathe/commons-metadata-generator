import { useMemo, useState } from "react";

const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "hi", name: "Hindi" },
  { code: "bn", name: "Bengali" },
  { code: "ta", name: "Tamil" },
  { code: "es", name: "Spanish" },
];

const INITIAL_LANGUAGE_CODES = ["en", "hi"];

export default function App() {
  const [image, setImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [selectedLanguages, setSelectedLanguages] = useState(INITIAL_LANGUAGE_CODES);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const selectedCount = useMemo(() => selectedLanguages.length, [selectedLanguages]);

  function handleImageChange(event) {
    const file = event.target.files?.[0];
    setResult(null);
    setError("");

    if (!file) {
      setImage(null);
      setPreviewUrl("");
      return;
    }

    setImage(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function toggleLanguage(code) {
    setSelectedLanguages((current) => {
      if (current.includes(code)) {
        return current.filter((item) => item !== code);
      }
      return [...current, code];
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setResult(null);
    setError("");

    if (!image) {
      setError("Upload an image first.");
      return;
    }

    if (!selectedLanguages.length) {
      setError("Select at least one language.");
      return;
    }

    const body = new FormData();
    body.append("image", image);
    selectedLanguages.forEach((code) => body.append("languages", code));

    setIsLoading(true);
    setStatus("Asking Gemini to inspect the image...");

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        body,
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Unable to analyze this image.");
      }

      setResult(payload);
      setStatus("Metadata suggestions generated.");
    } catch (requestError) {
      setError(requestError.message);
      setStatus("");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="workspace">
        <div className="panel upload-panel">
          <div>
            <p className="eyebrow">Wikimedia Commons helper</p>
            <h1>AI metadata generator</h1>
            <p className="intro">
              Upload an image, choose languages, and generate Commons-ready captions,
              descriptions, categories, and visible main subjects.
            </p>
          </div>

          <form className="form" onSubmit={handleSubmit}>
            <label className="drop-zone">
              <input type="file" accept="image/*" onChange={handleImageChange} />
              <span className="drop-title">Choose image</span>
              <span className="drop-subtitle">
                {image ? image.name : "JPEG, PNG, WebP, or GIF under 8 MB"}
              </span>
            </label>

            <fieldset>
              <legend>Output languages</legend>
              <div className="language-grid">
                {LANGUAGES.map((language) => (
                  <label className="language-option" key={language.code}>
                    <input
                      type="checkbox"
                      checked={selectedLanguages.includes(language.code)}
                      onChange={() => toggleLanguage(language.code)}
                    />
                    <span>{language.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <button className="primary-button" type="submit" disabled={isLoading}>
              {isLoading ? "Analyzing image..." : `Generate details (${selectedCount})`}
            </button>
          </form>
        </div>

        <div className="panel preview-panel">
          {previewUrl ? <img src={previewUrl} alt={`Preview of ${image.name}`} /> : null}
          {!previewUrl ? <div className="empty-preview">Image preview</div> : null}
        </div>
      </section>

      <section className={`status ${error ? "is-error" : ""}`} aria-live="polite">
        {error || status}
      </section>

      {result ? <Results result={result} /> : null}
    </main>
  );
}

function Results({ result }) {
  return (
    <section className="results">
      <LanguageResult title="Captions" values={result.captions} languages={result.languages} />
      <LanguageResult
        title="Descriptions"
        values={result.descriptions}
        languages={result.languages}
      />

      <div className="result-columns">
        <ChipGroup title="Categories" items={result.categories} isCategory />
        <ChipGroup title="Main subjects" items={result.main_subjects} />
      </div>

      {result.warnings.length ? (
        <div className="result-group warning-block">
          <h2>Uncertainties</h2>
          <ul>
            {result.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function LanguageResult({ title, values, languages }) {
  return (
    <div className="result-group">
      <h2>{title}</h2>
      {languages.map((language) => (
        <article className="text-result" key={language.code}>
          <span className="language-label">
            {language.name} ({language.code})
          </span>
          <p>{values[language.code] || "No suggestion returned."}</p>
        </article>
      ))}
    </div>
  );
}

function ChipGroup({ title, items, isCategory = false }) {
  return (
    <div className="result-group">
      <h2>{title}</h2>
      <div className="chip-list">
        {items.length ? (
          items.map((item) =>
            isCategory ? (
              <a
                className="chip"
                href={`https://commons.wikimedia.org/wiki/Category:${encodeURIComponent(
                  item.replaceAll(" ", "_"),
                )}`}
                target="_blank"
                rel="noreferrer"
                key={item}
              >
                Category:{item}
              </a>
            ) : (
              <span className="chip" key={item}>
                {item}
              </span>
            ),
          )
        ) : (
          <p className="empty-text">No suggestions returned.</p>
        )}
      </div>
    </div>
  );
}
