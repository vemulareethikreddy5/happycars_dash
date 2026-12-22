export function proofJobs(lines, booking, ids) {
  return lines
    .filter((l) => +l.amount > 0)
    .flatMap((line, i) =>
      (line.files || []).map((file) => ({
        booking,
        kind: "Payment screenshot",
        paymentId: ids[i],
        file,
      })),
    );
}
export function documentJobs(files, customer) {
  return files.map((file) => ({
    booking: customer,
    kind: "Customer document",
    file,
  }));
}
// Retain a confirmed ID if any subsequent upload fails. A retry uses only
// the remaining files and can never re-submit the reservation or payment.
export async function saveAndUpload(pending, save, build, upload, setStatus) {
  if (!pending.current) {
    const result = await save();
    pending.current = { result, jobs: build(result) };
  }
  const { jobs, result } = pending.current;
  while (jobs.length) {
    const msg =
      (result.id?.startsWith("HC") ? result.id + " saved" : "Customer saved") +
      " · " +
      jobs.length +
      " file(s) remaining";
    setStatus(msg + " · " + jobs[0].file.name);
    try {
      await upload(jobs[0], (step) => setStatus(msg + " · " + step));
      jobs.shift();
    } catch (error) {
      setStatus(msg);
      throw Error(msg + ". Retry to finish uploading. " + error.message);
    }
  }
  pending.current = null;
  setStatus("");
  return result;
}
