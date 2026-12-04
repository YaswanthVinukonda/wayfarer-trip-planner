# Wayfarer

A standalone trip planner that runs in any browser and installs to your phone's home screen.

## What it does

- **Trips with real cover photos.** Pick a destination and Wayfarer pulls a free-licence photo of the place from Wikipedia and Wikimedia Commons, with the photographer credited. You can search for another photo or upload your own.
- **Day-by-day itinerary.** There's a card for every day of the trip. Drag stops to reorder them or move them between days. You also get:
  - travel distance and time between stops, linked to Google Maps directions
  - an **Optimise** button that reorders a day's stops to cut travel
- **Live map.** Every stop is pinned and coloured by day, with dashed routes, your hotel, and saved ideas. On a wide screen the map sits beside the itinerary.
- **Discover.** See Wikipedia landmarks within 10 km of your destination with photos, or search any place on OpenStreetMap. One tap saves a place as an idea or adds it to a day.
- **Weather.** A forecast for trips in the next two weeks. For later trips, it shows the same dates last year so you know what to expect.
- **Bookings.** Flights, stays, trains, cars and tickets with confirmation codes (tap to copy) and a paid or to-pay status. Stays show on every itinerary day they cover.
- **Budget and split.** Planned versus spent against a budget, plus charts by category. You also get:
  - an expense log split equally, by exact amounts, or by shares
  - balances, and the fewest payments needed to settle up
  - a currency converter
- **Packing.** A checklist with ready-made sets: Essentials, Hot weather, Beach, City, Cold, Rainy season and Desert.
- **Journal and recap.** A daily journal with a mood for each day. After the trip you get a recap covering stops visited, distance, total and per-person cost. You can copy the recap as text.
- **Import from PDF.** Pick a tour itinerary, flight e-ticket, hotel confirmation or receipt, or paste an email's text. Wayfarer finds the dates, timed stops, flights, stays, confirmation codes and prices, and converts other currencies to the trip's currency. You review everything before it's added. It can also start a new trip from a PDF.
  - Built-in reading handles common layouts in your browser.
  - For any layout, including scanned PDFs, add your own Anthropic API key under **Reading by Claude**. The key stays in your browser and goes only to Anthropic.
- **Calendar export.** An `.ics` file for Google, Apple or Outlook calendars.
- **Offline.** After the first visit the app opens without a connection, and maps and photos you've already viewed stay cached.
- **Private.** Your trips are stored only in your browser. Use **••• → Export all trips** to back up or move them to another device.

## Run it

It's a static site with no build step. It needs no API keys; the Claude key for PDF reading is optional.

- **GitHub Pages:** go to Settings → Pages → Build and deployment, set the source to `main`, folder `/ (root)`, and save. The site appears at `https://<user>.github.io/wayfarer-trip-planner/`.
- **Locally:** run `python3 -m http.server` in this folder, then open http://localhost:8000.

On iPhone, open the site in Safari, tap Share, then **Add to Home Screen**. It then opens full screen like an app.

## Credits

- Map data © OpenStreetMap contributors, tiles © CARTO
- Places and photos from Wikipedia and Wikimedia Commons
- Weather from Open-Meteo
- Exchange rates from ExchangeRate-API
- Built with Leaflet, SortableJS and PDF.js
