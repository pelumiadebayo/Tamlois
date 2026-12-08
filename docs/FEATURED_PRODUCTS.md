# Featured products

Admin Products manages the product cards shown on the homepage and shop page. This catalogue is deliberately limited to four public records and links shoppers to the official Invenie store.

## Firestore model

`products/{slot-1..slot-4}` contains:

- `id`: the matching fixed slot ID;
- `name`: public product name;
- `price`: whole-Naira display price;
- `imageUrl`: a browser-optimized WebP upload stored as a bounded data URL. Existing HTTPS and site-relative images remain readable during migration;
- `productUrl`: HTTPS link on `app.invenie.com`;
- `displayOrder`: integer from 1 to 4;
- `createdAt` and `updatedAt`: server timestamps.

`productSettings/homepage` contains `showPrices` and `updatedAt`. It applies to every product card.

These documents contain no customer information. Signed-out visitors may read them. Only the configured owner UID may create, update or delete products or change the price setting. The fixed IDs prevent a fifth product document from passing the Rules validator.

## First use

Deploy the Rules:

```bash
firebase deploy --only firestore:rules
```

Then deploy the frontend, sign in as the owner, open **Admin → Products**, and save the products. Firestore creates the collection and settings document on their first successful writes; there is no table-creation or seed command.

The admin form accepts JPEG, PNG, WebP or AVIF files up to 10 MB. It resizes the image, converts it to WebP and limits the stored result before saving the product. Because the project currently has no file-storage service and has only four product documents, the optimized image is stored directly with its public Firestore product record. `products.imageUrl` is exempt from indexing.

Deploy both the Rules and the field-index exemption:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```
