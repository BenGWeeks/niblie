# Food profiles

The Food cupboard stores each household's foods independently of devices. A
feeder's Currently feeding selector records a timestamped assignment to a food
and its biscuit calibration. Foods can have different formulas and calibrations;
changing one does not copy its measurements to another.

Niblie saves a new food and its optional first biscuit sample together. If
photo cleanup briefly holds the database lock, the server retries the same
transaction with the same IDs. This never sends a feeder command.

Upload front and label photos from desktop or mobile web. The server validates
file bytes and size, keeps originals in private storage, and creates display
previews without EXIF metadata. Packaging photos are served only to authenticated,
two-factor-enrolled members of the owning household. Viewers can read; editors,
admins and owners can upload, edit and remove. Do not place uploads in public
assets or Git. Back up FOOD_PHOTOS_DIR with the database.

The nutrition editor supports as-fed analytical percentages, energy in kcal per
100 g, ingredients, additives, manufacturer guidance and a product-source URL.
Missing values are unknown, not zero. Biscuit weight calibration and manufacturer
portion guidance do not establish measured consumption by a particular animal.

Read packaging with AI uses a configured local Qwen vision endpoint. Only the
current food's front and label previews are sent. A JSON schema constrains the
response, and server validation rejects invalid units or percentages. The reader
returns an editable draft without writing to the database. Unreadable numbers
stay unknown. Inspect branding and labels carefully: unrelated bags in the
background can confuse a model. No model output triggers a device command.

The web-search link helps find the exact formula and flavour. A saved source URL
is a reference link, not proof that its contents were automatically checked.
Check the physical package when a web page and label disagree. Mark nutrition
reviewed only after checking it. The app does not currently provide personalised
medical advice or an automatic calorie prescription.

![Synthetic food cupboard](screenshots/food-library-demo.png)

![Synthetic nutrition profile](screenshots/food-profile-demo.png)

These screenshots contain synthetic households and food records, with placeholder
packaging illustrations. They do not show a real household's food or uploads.

Under a device's Currently feeding section, Calibrate food & portions records
weighed-and-counted biscuit samples (weight in grams and biscuit count) and measured
portion samples for that device and food. Portion samples can contain a count,
a measured weight, or both. Weight inferred from biscuit count is explicitly an
estimate. Saving a calibration never dispenses food. Calibration updates retain
previous assignments and measurements for historical interpretation.

Deleting a packaging photo queues private original and preview files for removal
in the same database transaction. A background cleanup retries filesystem failures;
household deletion uses the same queue through a database trigger. Keep the
`queue_deleted_food_photo` trigger when rebuilding the food-photo table in future
migrations, and back up the cleanup table with the database.

Packaging cards fit the complete image inside a fixed preview area, including
tall bags. Ingredients, additives and manufacturer feeding guidance remain
visible without disclosure controls. The product-search link opens a browser
search; the local packaging reader does not perform autonomous web research.

Food lives under Household. The food page also records 10/20/30 g or custom
weighed-and-counted samples. A new sample versions all current assignments for
that food, preserving portion calibrations and historical assignments. Device
calibration explicitly identifies the selected formula and feeder.
