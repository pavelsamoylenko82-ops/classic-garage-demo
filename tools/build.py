import hashlib
import html
import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


def esc(value):
    return html.escape(str(value), quote=True)


def file_version(relpath):
    return hashlib.sha1((ROOT / relpath).read_bytes()).hexdigest()[:8]


def render(template, context):
    def replace(match):
        key = match.group(1)
        if key not in context:
            raise KeyError(f"Unknown template token: {key}")
        return str(context[key])

    result = re.sub(r"\{\{([a-zA-Z0-9_]+)\}\}", replace, template)
    leftover = re.findall(r"\{\{[^}]+\}\}", result)
    if leftover:
        raise ValueError(f"Unresolved template tokens: {leftover}")
    return result


def main():
    data = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
    ctx = {}

    ctx["site_url"] = data["site_url"]
    for key, value in data["brand"].items():
        ctx[f"brand_{key}"] = esc(value)

    contacts = data["contacts"]
    for key in ("phone_main", "phone_second"):
        ctx[f"{key}_display"] = esc(contacts[key]["display"])
        ctx[f"{key}_tel"] = esc(contacts[key]["tel"])
    ctx["email"] = esc(contacts["email"])
    for key, value in contacts["address"].items():
        ctx[f"address_{key}"] = esc(value)
    for key, value in contacts["hours"].items():
        ctx[f"hours_{key}"] = esc(value)
    for key, value in contacts["coords"].items():
        ctx[f"coords_{key}"] = esc(value)
    for key, value in contacts["links"].items():
        ctx[f"link_{key}"] = esc(value)
    ctx["mailto"] = "mailto:" + esc(contacts["email"])
    ctx["coords_schema_lat"] = contacts["coords"]["lat"]
    ctx["coords_schema_lng"] = contacts["coords"]["lng"]

    rating = data["rating"]
    ctx["rating_display"] = esc(rating["display"])
    ctx["rating_value"] = rating["value"]
    ctx["rating_reviews"] = rating["reviews"]
    ctx["rating_ratings"] = rating["ratings"]
    ctx["rating_source"] = esc(rating["source"])
    ctx["rating_date"] = esc(rating["date"])

    ctx["privacy_version"] = esc(data["privacy"]["version"])
    ctx["privacy_law"] = esc(data["privacy"]["law"])

    # Static asset cache-busting versions.
    for key, rel in {
        "css_styles_v": "css/styles.css",
        "css_fonts_v": "css/fonts.css",
        "js_v": "js/main.js",
        "logo_mark_v": "assets/brand/classic-garage-logo-mark.png",
        "photo01_v": "assets/photos/01-classic-on-lift.jpg",
        "photo02_v": "assets/photos/02-modern-workshop.jpg",
        "photo03_v": "assets/photos/03-classic-cars-in-workshop.jpg",
        "photo04_v": "assets/photos/04-suspension-on-lift.jpg",
        "photo05_v": "assets/photos/05-mechanic-with-suv.jpg",
    }.items():
        ctx[key] = file_version(rel)

    # Services: four groups rendered as accessible tabs.
    tabs, panels = [], []
    for idx, group in enumerate(data["services"]):
        active = idx == 0
        gid = esc(group["id"])
        tabs.append(
            f'<button class="tabs__button" id="tab-{gid}" type="button" role="tab" '
            f'aria-selected="{"true" if active else "false"}" '
            f'aria-controls="panel-{gid}" tabindex="{0 if active else -1}">'
            f'{esc(group["tab"])}</button>'
        )
        items = "".join(f"<li>{esc(item)}</li>" for item in group["items"])
        hidden = "" if active else " hidden"
        panels.append(
            f'<div class="tab-panel" id="panel-{gid}" role="tabpanel" '
            f'aria-labelledby="tab-{gid}" tabindex="0"{hidden}>'
            f'<div class="tab-panel__inner">'
            f'<div class="tab-panel__meta"><span>{esc(group["index"])}</span>'
            f'<span>{esc(group["tab"])}</span></div>'
            f'<h3>{esc(group["title"])}</h3>'
            f'<p class="tab-panel__summary">{esc(group["summary"])}</p>'
            f'<ul class="service-list">{items}</ul>'
            f'<p class="tab-panel__note">{esc(group["note"])}</p>'
            f'</div></div>'
        )
    ctx["services_tabs_html"] = "\n".join(tabs)
    ctx["services_panels_html"] = "\n".join(panels)
    ctx["extra_services_html"] = " · ".join(esc(x) for x in data["extra_services"])

    # Booking modal service radios.
    booking_options = []
    for idx, opt in enumerate(data["booking_options"]):
        oid = esc(opt["id"])
        checked = " checked" if idx == 0 else ""
        booking_options.append(
            f'<label class="choice-chip" for="bookingService-{oid}">'
            f'<input id="bookingService-{oid}" type="radio" name="service" '
            f'value="{oid}"{checked}><span>{esc(opt["label"])}</span></label>'
        )
    ctx["booking_options_html"] = "\n".join(booking_options)

    # Reviews with real attribution and source link.
    reviews_html = []
    for review in data["reviews"]:
        size = esc(review["size"])
        reviews_html.append(
            f'<article class="review-card review-card--{size} reveal">'
            f'<span class="review-card__mark" aria-hidden="true">&laquo;</span>'
            f'<blockquote><p>{esc(review["quote"])}</p></blockquote>'
            f'<p class="review-card__detail">{esc(review["detail"])}</p>'
            f'<footer><strong>{esc(review["author"])}</strong>'
            f'<span>{esc(review["date"])} · <a href="{ctx["link_yandex_org"]}" '
            f'target="_blank" rel="noopener noreferrer">Яндекс Карты</a></span></footer>'
            f'</article>'
        )
    ctx["reviews_html"] = "\n".join(reviews_html)

    # FAQ uses native details/summary, no script dependency.
    faq_html = []
    for idx, item in enumerate(data["faq"], 1):
        faq_html.append(
            f'<details class="faq-item reveal">'
            f'<summary><span class="faq-item__num">{idx:02d}</span>'
            f'<span class="faq-item__question">{esc(item["q"])}</span>'
            f'<span class="faq-item__icon" aria-hidden="true"></span></summary>'
            f'<div class="faq-item__answer"><p>{esc(item["a"])}</p></div>'
            f'</details>'
        )
    ctx["faq_html"] = "\n".join(faq_html)

    # Interactive task selector. The brake disc direction is the default.
    default_id = next(t["id"] for t in data["selector_tasks"] if t.get("variant"))
    chips = []
    for task in data["selector_tasks"]:
        active = task["id"] == default_id
        chips.append(
            f'<button class="task-chip" type="button" '
            f'data-task-id="{esc(task["id"])}" '
            f'aria-pressed="{"true" if active else "false"}">'
            f'{esc(task["label"])}</button>'
        )
    ctx["selector_chips_html"] = "\n".join(chips)

    disc = data["offers"]["disc"]
    removed, oncar = disc["options"]["removed"], disc["options"]["oncar"]
    for short, option in (("removed", removed), ("oncar", oncar)):
        for key, value in option.items():
            ctx[f"disc_{short}_{key}"] = esc(value)
    ctx["disc_eyebrow"] = esc(disc["eyebrow"])
    ctx["disc_title"] = esc(disc["title"])
    ctx["disc_intro"] = esc(disc["intro"])
    ctx["disc_limits"] = esc(disc["limits"])
    ctx["disc_other"] = esc(disc["other"])
    ctx["disc_promo_until"] = esc(disc["promo_until"])
    ctx["disc_removed_initial_note"] = esc(f'{removed["badge"]}. {removed["note"]}')
    ctx["disc_oncar_initial_note"] = esc(f'{oncar["badge"]}. {oncar["note"]}')

    selector_payload = {"tasks": data["selector_tasks"], "disc": disc}
    ctx["selector_json"] = json.dumps(
        selector_payload, ensure_ascii=False, separators=(",", ":")
    ).replace("<", "\\u003c")

    # Footer social links built from the same source data.
    social_html = []
    for social in data["socials"]:
        social_html.append(
            f'<a href="{esc(social["url"])}" target="_blank" rel="noopener noreferrer">'
            f'{esc(social["label"])}</a>'
        )
    for label, key in (("WhatsApp", "whatsapp"), ("Telegram", "telegram"), ("Viber", "viber")):
        social_html.append(
            f'<a href="{ctx["link_" + key]}" target="_blank" rel="noopener noreferrer">{label}</a>'
        )
    ctx["social_links_html"] = "\n".join(social_html)

    # Structured data.
    l = contacts["links"]
    org = {
        "@context": "https://schema.org",
        "@type": "AutoRepair",
        "@id": data["site_url"] + "#organization",
        "name": data["brand"]["name"],
        "alternateName": data["brand"]["heritage_name"] + " / " + data["brand"]["name"],
        "legalName": data["brand"]["legal_name"],
        "slogan": data["brand"]["slogan"],
        "url": data["site_url"],
        "telephone": "+" + contacts["phone_main"]["tel"].lstrip("+"),
        "email": contacts["email"],
        "image": [
            data["site_url"] + "assets/photos/0" + str(i) + "-" + name
            for i, name in (
                (1, "classic-on-lift.jpg"),
                (2, "modern-workshop.jpg"),
                (3, "classic-cars-in-workshop.jpg"),
                (4, "suspension-on-lift.jpg"),
                (5, "mechanic-with-suv.jpg"),
            )
        ],
        "logo": data["site_url"] + "assets/brand/classic-garage-logo-mark.png",
        "address": {
            "@type": "PostalAddress",
            "streetAddress": contacts["address"]["street"],
            "addressLocality": contacts["address"]["city"],
            "addressCountry": contacts["address"]["country"],
        },
        "geo": {
            "@type": "GeoCoordinates",
            "latitude": contacts["coords"]["lat"],
            "longitude": contacts["coords"]["lng"],
        },
        "openingHoursSpecification": [
            {
                "@type": "OpeningHoursSpecification",
                "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
                "opens": contacts["hours"]["opens"],
                "closes": contacts["hours"]["closes"],
            }
        ],
        "hasMap": l["yandex_org"],
        "sameAs": [s["url"] for s in data["socials"]] + [l["yandex_org"]],
        "aggregateRating": {
            "@type": "AggregateRating",
            "ratingValue": rating["value"],
            "reviewCount": rating["reviews"],
            "ratingCount": rating["ratings"],
            "bestRating": 5,
        },
    }
    ctx["jsonld"] = json.dumps(org, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )

    template = (ROOT / "src" / "index.template.html").read_text(encoding="utf-8")
    out = render(template, ctx)
    (ROOT / "index.html").write_text(out, encoding="utf-8", newline="\n")
    print(f"Built index.html: {len(out.encode('utf-8'))} bytes, {len(ctx)} tokens")

    ctx["css_notfound_v"] = file_version("css/not-found.css")
    not_found_template = (ROOT / "src" / "404.template.html").read_text(encoding="utf-8")
    not_found = render(not_found_template, ctx)
    (ROOT / "404.html").write_text(not_found, encoding="utf-8", newline="\n")
    print(f"Built 404.html: {len(not_found.encode('utf-8'))} bytes")


if __name__ == "__main__":
    main()
