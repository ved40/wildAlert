/** Inline message under an input. Pair with aria-invalid on the input. */
export default function FieldError({ message, id }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm text-red-700">
      {message}
    </p>
  );
}
