SAFI FIBRE OPTIQUE — VERSION CONNECTÉE À SUPABASE

Fichiers :
- index.html : catalogue public dynamique
- admin.html : connexion et gestion des catégories / produits / photos / prix / stocks
- config.js : URL et clé Publishable Supabase

IMPORTANT :
1. La base Supabase et les politiques RLS doivent déjà être configurées avec le script SQL exécuté dans votre projet.
2. Le compte admin doit exister dans Supabase Authentication. L'adresse attendue est 8amidh@gmail.com.
3. N'ajoutez JAMAIS une clé Secret ou service_role dans config.js.
4. Déployer les trois fichiers à la racine du même hébergement (GitHub Pages, Netlify, etc.). Les pages utilisent des modules JavaScript et doivent être servies par HTTP/HTTPS, pas ouvertes en double-cliquant sur le fichier.
5. Ouvrir index.html pour le catalogue et admin.html pour l'administration.

Schéma utilisé : categories(id, name, slug) et products(id, category_id, name, reference, description, price, available, stock, image_url, created_at, updated_at). Bucket Storage : product-images.

Les produits présents uniquement dans l'ancien HTML n'ont pas été importés automatiquement : le HTML source comportait des balises article/div cassées et des fiches incomplètes. Ajoutez les produits propres via admin.html.
