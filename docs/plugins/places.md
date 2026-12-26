# Weather and places

## Weather

The weather now, a chart for the hours ahead, sunrise and sunset, and the next seven days. Add "radar" to see where it is raining: places in the United States get a moving map, others a link to one.

![The weather in London with an hourly temperature chart and the week ahead](../../plugins/weather-slot/screenshots/1.png)

- `weather in rome`
- `rome weather`
- `will it rain tomorrow in lisbon`
- `10 day forecast chicago`
- `sunset in oslo`
- `!weather rome`
- `miami weather radar`

With a default city set, you can leave the place out:

- `weather`
- `do i need an umbrella`

| Setting | What it does | Default |
| --- | --- | --- |
| Temperature units | Fahrenheit or Celsius | fahrenheit |
| Wind speed units | Miles or kilometers per hour, meters per second, or knots | mph |
| Pressure units | mmHg, inHg, hPa or kPa | mmHg |
| Precipitation units | Inches or millimeters | inch |
| Time format | 12-hour, 24-hour, or whatever your browser's language uses | auto |
| Default city | Used when a search names no place. Write the city, the state or region, and the country if the name is common: `Springfield, Illinois, USA` | Empty |

**Outside services:** your server asks OpenStreetMap (`nominatim.openstreetmap.org`) where the place is, and Open-Meteo (`api.open-meteo.com`) for its weather. Radar searches in the United States also ask the National Weather Service (`api.weather.gov`) which radar covers the place, and its map (`radar.weather.gov`) comes through your server. Elsewhere the radar link goes to `windy.com`, and only if you follow it.

## Places

Shops, restaurants and sights near you or near any place you name, with opening hours, phone numbers, directions and a map.

![A list of coffee shops beside a map with numbered pins](../../plugins/osm-slot/screenshots/1.png)

This one needs a free [HERE key](../keys.md#here-for-places), and a point on the map that counts as "near me".

- `coffee near me`
- `pizza in brooklyn`
- `cafes around chicago`
- `pharmacy open now`
- `directions to eiffel tower`
- `tower of london`
- `where can i buy stamps near me`
- `where can i get my keys cut in boston`

| Setting | What it does | Default |
| --- | --- | --- |
| HERE API key | Needed for every search | Empty |
| Default latitude | The point to search around, first number | Empty |
| Default longitude | The point to search around, second number | Empty |
| Default location label | What the card calls that point | Home |
| Ask browser for precise location | Adds a button that searches around where you are now | Off |
| Search radius | How far to look, in miles: 2, 5, 10, 15, 25 or 50 | 10 |
| Results count | How many places to list, from 3 to 30 | 5 |
| Distance unit | Miles or kilometers | miles |
| Custom map tile URL | Another map picture service, if you don't want OpenStreetMap's | Empty |
| Dark map tile URL | The same for dark mode | Empty |
| Map appearance | Follow the theme, always light, or always dark. The moon or sun button on the map changes it for one browser | Follow theme |
| Use OpenStreetMap geocoding | Asks OpenStreetMap too when it isn't clear which place you mean | On |
| Nominatim endpoint | Which OpenStreetMap address server to ask. Change it if you run your own | `https://nominatim.openstreetmap.org/search` |
| Debug mode | Shows a card with the reason when nothing is found, and writes details to the server's log | Off |

To find the two numbers, open any map website, right-click your town and copy them. A point in the middle of town works as well as your front door.

**Outside services:** your server sends the search and the point it searches around to HERE (`hereapi.com`), and place names to OpenStreetMap (`nominatim.openstreetmap.org`). The map itself is different: your browser loads its pictures straight from `tile.openstreetmap.org`, or from the map service you set, so that service sees your IP address and which area you look at.

The map has two buttons of its own. The round target moves the map to where you are, once your browser has asked you. That position stays in your browser, though the map service sees which area you look at. The moon or sun switches the map between light and dark, and your browser remembers it. It isn't shown when the map service has no dark version.

The **Use my location** button above the list is different: your browser asks for permission, then your own server gets the position and searches around it. If you refuse, the server guesses the area from your IP address with `free.freeipapi.com` or `ipwho.is`. Without the button, neither happens.
