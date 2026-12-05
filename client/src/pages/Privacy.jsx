export default function Privacy() {
  return (
    <div className="mx-auto max-w-2xl space-y-5 text-stone-700">
      <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Privacy and ethics</h1>
      <p>
        WildAlert is a student community project at Siddaganga Institute of Technology, Tumakuru.
        This page explains what we collect and why.
      </p>

      <section className="card space-y-2">
        <h2 className="font-semibold text-stone-900">When you report an animal</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>We collect the animal’s location, the photo and description you give, and the kind of animal.</li>
          <li>Your <strong>name and phone are optional</strong> and kept only if you tick the box agreeing to share them with the responder who accepts your case.</li>
          <li>The public tracking page shows an approximate location (about 1 km), never your contact details.</li>
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold text-stone-900">When you register as a rescuer or vet</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>We store your license number, contact details, base location and the animals you handle.</li>
          <li>An administrator checks your license before you can be dispatched. Your location is used only to find the nearest case.</li>
          <li>Your name and organisation are shown to a reporter only after you accept their case.</li>
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold text-stone-900">Community survey</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Taking part is voluntary and anonymous — we do not record names or phone numbers.</li>
          <li>Responses are used only for this college project and reported as totals.</li>
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold text-stone-900">Safety</h2>
        <p className="text-sm">
          Never handle snakes, large animals or animals that may carry disease. Keep a safe
          distance and wait for a trained responder. Automatic triage is guidance only; a
          responder or vet makes the real assessment.
        </p>
      </section>
    </div>
  );
}
