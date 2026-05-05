export default function PredictionResultPanel({ prediction }) {
  if (!prediction) return null;

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>AI Prediction Result</h3>
      <p>
        Risk Level: <span className={`badge ${prediction.risk_level}`}>{prediction.risk_level}</span>
      </p>
      <p>{prediction.explanation}</p>
      <h4>Recommendations</h4>
      <ul>
        {(prediction.recommendations || []).map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
