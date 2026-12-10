"use client";

import { useActionState, useState } from "react";
import type { CompanyInput } from "@/domain/company";
import { approve, type ActionState } from "../../../actions";

type Props = { submissionId: string; initial: Partial<CompanyInput>; lockSlug: boolean };

export function CompanyEditor({ submissionId, initial, lockSlug }: Props) {
  const [state, action, pending] = useActionState<ActionState, FormData>(approve, { error: null });
  const [coords, setCoords] = useState({
    lat: initial.lat?.toString() ?? "",
    lng: initial.lng?.toString() ?? "",
    source: initial.geocodeSource ?? "",
  });
  const [geoMsg, setGeoMsg] = useState<string | null>(null);

  async function geocode(form: HTMLFormElement | null) {
    const address = (form?.elements.namedItem("address") as HTMLInputElement | null)?.value ?? "";
    setGeoMsg("Looking up…");
    const res = await fetch(`/api/admin/geocode?address=${encodeURIComponent(address)}`);
    if (!res.ok) {
      const e = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      return setGeoMsg(e?.error?.message ?? "Lookup failed");
    }
    const g = (await res.json()) as { lat: number; lng: number; source: string };
    setCoords({ lat: String(g.lat), lng: String(g.lng), source: g.source });
    setGeoMsg("Found. Check the pin position after publishing.");
  }

  return (
    <form className="form form--grid" action={action}>
      <input type="hidden" name="submissionId" value={submissionId} />
      <label className="field"><span>Name</span><input name="name" required defaultValue={initial.name} /></label>
      <label className="field">
        <span>Slug (URL)</span>
        <input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={initial.slug} readOnly={lockSlug} />
      </label>
      <label className="field"><span>Website</span><input name="website" type="url" required defaultValue={initial.website} /></label>
      <label className="field">
        <span>Status</span>
        <select name="status" defaultValue={initial.status ?? "private"}>
          <option value="private">Private</option>
          <option value="public">Public</option>
          <option value="acquired">Acquired</option>
        </select>
      </label>
      <label className="field"><span>Founded <small>(sourced, or empty)</small></span><input name="foundedYear" type="number" min={1900} max={2100} defaultValue={initial.foundedYear ?? ""} /></label>
      <label className="field field--wide"><span>SF address</span><input name="address" required defaultValue={initial.address} /></label>
      <label className="field field--wide"><span>Address source link</span><input name="addressSourceUrl" type="url" required defaultValue={initial.addressSourceUrl} /></label>
      <div className="field field--wide">
        <span>Coordinates</span>
        <div className="row-inline">
          <input name="lat" aria-label="Latitude" placeholder="Latitude" required inputMode="decimal" value={coords.lat} onChange={(e) => setCoords({ ...coords, lat: e.target.value, source: "Manual (admin)" })} />
          <input name="lng" aria-label="Longitude" placeholder="Longitude" required inputMode="decimal" value={coords.lng} onChange={(e) => setCoords({ ...coords, lng: e.target.value, source: "Manual (admin)" })} />
          <button type="button" className="btn" onClick={(e) => geocode(e.currentTarget.form)}>Find from address</button>
        </div>
        <input type="hidden" name="geocodeSource" value={coords.source} />
        {geoMsg && <small role="status">{geoMsg}</small>}
      </div>
      <label className="field">
        <span>Job board</span>
        <select name="atsProvider" defaultValue={initial.ats?.provider ?? ""}>
          <option value="">None</option>
          <option value="greenhouse">Greenhouse</option>
          <option value="ashby">Ashby</option>
          <option value="lever">Lever</option>
        </select>
      </label>
      <label className="field"><span>Board slug</span><input name="atsSlug" defaultValue={initial.ats?.slug ?? ""} /></label>

      <fieldset className="field--wide fieldset">
        <legend>Add a valuation <small>(optional; existing ones are kept)</small></legend>
        <div className="row-inline">
          <input name="valAmount" aria-label="Amount" inputMode="decimal" placeholder="15.5" />
          <select name="valUnit" aria-label="Unit" defaultValue="B"><option value="B">billion USD</option><option value="M">million USD</option></select>
          <input name="valAsOf" aria-label="As of" type="date" />
        </div>
        <div className="row-inline">
          <select name="valKind" aria-label="Kind" defaultValue="primary_round">
            <option value="primary_round">Funding round</option>
            <option value="tender_offer">Tender offer</option>
            <option value="secondary">Secondary sale</option>
            <option value="acquisition">Acquisition</option>
          </select>
          <input name="valRound" aria-label="Round name" placeholder="Series D (optional)" />
        </div>
        <input name="valSource" aria-label="Valuation source link" type="url" placeholder="https:// source for this figure" />
      </fieldset>

      <label className="field field--wide"><span>Review note <small>(optional)</small></span><input name="note" maxLength={500} /></label>
      {state.error && <p className="notice field--wide" role="alert">{state.error}</p>}
      <div className="field--wide">
        <button type="submit" className="btn btn--solid" disabled={pending}>{pending ? "Publishing…" : "Approve and publish"}</button>
      </div>
    </form>
  );
}
