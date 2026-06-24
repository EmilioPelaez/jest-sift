const { render, screen } = require('@testing-library/react');
const Card = require('../src/Card');

// Intentionally failing: actual render uses <div>/<h2>, not <section>/<h1>
test('renders card with correct structure', () => {
  const { container } = render(<Card title="Welcome" />);
  expect(container.firstChild).toMatchInlineSnapshot(`
    <section
      class="card"
    >
      <h1
        class="card-title"
      >
        Welcome
      </h1>
    </section>
  `);
});

// Intentionally failing: "Wrong content" is not in the DOM
test('renders body text when provided', () => {
  render(<Card title="Title" body="Some content here" />);
  expect(screen.getByText('Wrong content')).toBeInTheDocument();
});
