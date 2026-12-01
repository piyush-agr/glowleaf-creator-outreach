export default function Home() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-3xl font-semibold">Lock every creator deal in one upload</h1>
      <form className="mt-6 flex flex-col gap-4" action="/api/campaigns" method="post" encType="multipart/form-data">
        <label className="flex flex-col gap-2">Roster (.xlsx)<input type="file" name="file" accept=".xlsx,.xlsm" required /></label>
        <label className="flex gap-2"><input type="checkbox" name="demo" value="1" />Demo mode (short timers)</label>
        <button className="w-fit rounded-lg bg-[#123B2A] px-4 py-2 text-[#F3EFE6]">Upload roster</button>
      </form>
      <p className="mt-6"><a className="underline" href="/glowleaf-template.xlsx">Download template</a> · <a className="underline" href="/sample-roster.xlsx">Sample roster</a></p>
    </main>
  );
}
