const { truncate } = require('./format');

function Card({ title, body, footer }) {
  return (
    <div className="card">
      <h2 className="card-title">{title}</h2>
      {body && <p className="card-body">{truncate(body, 100)}</p>}
      {footer && <div className="card-footer">{footer}</div>}
    </div>
  );
}

module.exports = Card;
