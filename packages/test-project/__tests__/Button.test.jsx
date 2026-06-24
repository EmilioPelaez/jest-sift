const { render, screen } = require('@testing-library/react');
const Button = require('../src/Button');

test('renders button with label', () => {
  render(<Button label="Click me" />);
  expect(screen.getByRole('button', { name: 'Click me' })).toBeInTheDocument();
});

test('renders default button variant', () => {
  const { container } = render(<Button label="Submit" />);
  expect(container.firstChild).toMatchSnapshot();
});

// Intentionally failing: disabled does not change variant; expected class is wrong
test('renders disabled button with secondary variant', () => {
  const { container } = render(<Button label="Cancel" disabled />);
  expect(container.firstChild).toMatchInlineSnapshot(`
    <button
      class="btn btn-secondary"
      disabled=""
    >
      Cancel
    </button>
  `);
});
