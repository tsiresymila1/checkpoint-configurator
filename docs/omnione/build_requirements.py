"""Build the plain-language warehouse configurator specification."""
from pathlib import Path
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.table import Table
from docx.text.paragraph import Paragraph
import html

ROOT = Path(__file__).resolve().parent
doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.5), Inches(11)
sec.top_margin = sec.bottom_margin = Inches(.65)
sec.left_margin = sec.right_margin = Inches(.75)
sec.header_distance = sec.footer_distance = Inches(.28)
for name in ['Normal', 'Title', 'Subtitle', 'Heading 1', 'Heading 2', 'Heading 3']:
    style = doc.styles[name]
    style.font.name = 'Calibri'
    style.font.color.rgb = RGBColor(0, 0, 0)
doc.styles['Normal'].font.size = Pt(11)
doc.styles['Normal'].paragraph_format.space_after = Pt(7)
doc.styles['Normal'].paragraph_format.line_spacing = 1.08
for name, size in [('Title', 26), ('Heading 1', 19), ('Heading 2', 13)]:
    doc.styles[name].font.size = Pt(size)
    doc.styles[name].paragraph_format.space_before = Pt(10)
    doc.styles[name].paragraph_format.space_after = Pt(7)
    doc.styles[name].paragraph_format.keep_with_next = True
header = sec.header.paragraphs[0]
header.text = 'CPG Studio   |   Cahier des charges du configurateur d’entrepôt'
header.style = doc.styles['Normal']
header.runs[0].font.size = Pt(9)
foot = sec.footer.paragraphs[0]
foot.alignment = WD_ALIGN_PARAGRAPH.RIGHT
foot.add_run('Version 1   •   2 novembre 2026   •   Page ').font.size = Pt(9)
field = OxmlElement('w:fldSimple'); field.set(qn('w:instr'), 'PAGE'); foot._p.append(field)
doc.core_properties.title = 'Cahier des charges du configurateur entrepôt CPG Studio'
doc.core_properties.subject = 'Fonctionnalités et développement étape par étape sans inscription dans le configurateur'
doc.core_properties.author = 'CPG Studio'

def p(text, bold=False):
    par = doc.add_paragraph()
    par.add_run(text).bold = bold
    return par

def h(text):
    doc.add_heading(text, level=2)

def page(title):
    doc.add_page_break()
    doc.add_heading(title, level=1)

def bullets(items):
    for item in items:
        par = doc.add_paragraph(item, style='List Bullet')
        par.paragraph_format.space_after = Pt(4)

def table(headers, rows, widths):
    t = doc.add_table(rows=1, cols=len(headers))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    for c,w in zip(t.columns,widths): c.width = Inches(w)
    for i,label in enumerate(headers): t.rows[0].cells[i].text = label
    rep = OxmlElement('w:tblHeader'); t.rows[0]._tr.get_or_add_trPr().append(rep)
    for row in rows:
        for cell,text in zip(t.add_row().cells,row): cell.text = str(text)
    for ri,row in enumerate(t.rows):
        # Let rows expand, but do not split a single record over two pages.
        trpr = row._tr.get_or_add_trPr(); trpr.append(OxmlElement('w:cantSplit'))
        for ci,cell in enumerate(row.cells):
            cell.width = Inches(widths[ci])
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            props = cell._tc.get_or_add_tcPr()
            borders = OxmlElement('w:tcBorders')
            for edge in ['top','left','bottom','right']:
                b = OxmlElement('w:'+edge); b.set(qn('w:val'),'single'); b.set(qn('w:sz'),'4'); b.set(qn('w:color'),'D9D9D9'); borders.append(b)
            props.append(borders)
            margins = OxmlElement('w:tcMar')
            for edge in ['top','left','bottom','right']:
                m=OxmlElement('w:'+edge); m.set(qn('w:w'),'85'); m.set(qn('w:type'),'dxa'); margins.append(m)
            props.append(margins)
            shade=OxmlElement('w:shd'); shade.set(qn('w:fill'),'003144' if ri==0 else ('F1F5F7' if ri%2==0 else 'FFFFFF')); props.append(shade)
            for par in cell.paragraphs:
                par.paragraph_format.space_after = Pt(2)
                par.paragraph_format.line_spacing = 1.02
                for run in par.runs:
                    run.font.size = Pt(10)
                    if ri==0: run.bold=True; run.font.color.rgb=RGBColor(255,255,255)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)

doc.add_paragraph('Cahier des charges du configurateur entrepôt CPG Studio', style='Title')
p('Fonctionnalités à développer étape par étape', True)
p('Version 1 • 2 novembre 2026 • Document de travail à valider avec Checkpoint')
h('Pourquoi ce document existe')
p('Nous voulons permettre à un utilisateur de décrire un entrepôt, ses produits et son activité, puis de comparer des solutions de stockage. L’outil doit présenter un aménagement 3D, des résultats compréhensibles et un rapport. Ce document explique ce qu’il faut construire et comment vérifier que chaque partie fonctionne.')
h('Décision de périmètre')
p('Le parcours commence directement par le bâtiment. Il ne contient aucune étape Register, aucun formulaire de coordonnées et aucune collecte de prospects. L’utilisateur utilise son compte et un workspace déjà existants dans CPG Studio. La connexion à l’application reste distincte du configurateur.')
p('Aucune fonctionnalité IA, aucun import PDF ou DWG et aucun paiement ne sont inclus dans ce cahier des charges. Ces besoins pourront faire l’objet d’un autre document.')
h('Comment utiliser ce cahier des charges')
bullets(['Lire les étapes dans l’ordre. Chaque étape présente le but, les saisies, les résultats et un test simple.', 'Développer une étape puis faire valider ses critères avant de passer à la suivante.', 'Les exemples chiffrés servent à tester les calculs. Ils ne sont pas des valeurs par défaut obligatoires.', 'Les points portant la mention À valider nécessitent une décision de Checkpoint avant utilisation commerciale.'])
h('Origine des règles')
p('Le relevé du prototype Warehouse Wizard de prototype.omnione.ca sert de référence fonctionnelle. Les calculs de base ont été confrontés à des résultats observés. Les règles d’ingénierie, les tarifs et le placement complet doivent être approuvés ; une observation du prototype ne vaut pas approbation métier.')

page('Vue du parcours et mots à connaître')
table(['Ordre','Étape','Ce que fait l’utilisateur'],[
('1','Bâtiment','Décrit l’espace et les obstacles.'),('2','Produits','Décrit les palettes à stocker.'),('3','Activité','Décrit les entrées et sorties de palettes.'),('4','Manutention','Compare les types de chariots.'),('5','Stockage','Choisit et compare les aménagements.'),('6','Budget interne','Estime les coûts si son rôle l’autorise.'),('7','Rapport','Relit et exporte sa configuration.')],[.45,1.45,5.1])
p('La vue 3D reste disponible pendant la configuration. L’étape Budget est masquée aux utilisateurs non autorisés. Le passage du stockage au rapport reste possible sans budget.')
h('Glossaire simple')
table(['Mot','Signification dans cet outil'],[
('Workspace','Dossier de travail partagé contenant une configuration enregistrée.'),('SKU','Référence de produit. Exemple : un modèle de carton sur palette.'),('Position palette','Une place de stockage pour une palette complète.'),('Baie','Un module de rack entre deux cadres verticaux.'),('Niveau','Une hauteur de stockage dans une baie.'),('Rangée','Un ensemble de baies alignées.'),('Allée','Le passage réservé à la circulation ou à la manutention.'),('PPH','Nombre de palettes déplacées en une heure.'),('MHE','Équipements de manutention, notamment les chariots.'),('Capacité et allocation','Capacité : places physiquement disponibles. Allocation : places attribuées aux produits.')],[1.5,5.5])
h('Unités et lecture des chiffres')
p('Première version de référence : bâtiment en pieds, produits en pouces, charges en livres, budget en dollars canadiens. Chaque champ et chaque résultat porte son unité. Un changement futur vers les mètres devra convertir les valeurs sans changer la géométrie réelle. Les symboles et les arrondis doivent rester cohérents dans les formulaires, la 3D et le rapport.')

page('Étape 1 Décrire le bâtiment')
p('But : connaître la place disponible avant d’installer des racks. L’utilisateur saisit les dimensions du bâtiment ; les résultats se mettent à jour sans bouton Calculer.')
h('Champs à prévoir')
table(['Champ','Explication simple','Règle proposée'],[
('Longueur et largeur','Dimensions du sol.','Minimum 50 ft pour chacune.'),('Hauteur libre','Hauteur réellement utilisable sous les obstacles du plafond.','De 10 à 80 ft.'),('Espacement X et Y','Distance souhaitée entre deux lignes de poteaux dans chaque direction.','Minimum 10 ft.'),('Largeur et profondeur du poteau','Dimensions de la section de chaque poteau.','Minimum 0,5 ft ; pas de 0,5.'),('Dégagement autour du poteau','Distance à garder libre entre un rack et un poteau.','Minimum 0 ; pas de 0,5 ft.'),('Dégagement des quatre murs','Distance à garder entre les racks et les murs avant, arrière, gauche et droit.','Minimum 0 ; pas de 0,5 ft.')],[1.45,3.05,2.5])
p('Ces bornes reprennent les champs observés du prototype et constituent une proposition à approuver. Les limites manquantes doivent être fixées avant de publier le formulaire. Après approbation, une nouvelle configuration démarre aux valeurs minimales valides ; les valeurs sauvegardées d’un workspace sont conservées.')
h('Résultats à montrer')
bullets(['Surface du sol et volume du bâtiment.', 'Nombre de lignes de poteaux dans chaque direction, nombre total de poteaux et espacement réel.', 'Espace utilisable après retrait des distances aux murs.', 'Avertissement si les dégagements ne laissent plus de place pour un rack.'])
h('Exemple facile à vérifier')
p('Pour 500 × 400 ft et 22 ft de hauteur : surface = 200 000 sqft ; volume = 4 400 000 ft³. Avec 8 ft devant et derrière, la longueur utile est 484 ft. Avec 6 ft à gauche et à droite, la largeur utile est 388 ft.')
h('Critères de validation')
p('BAT01 — Modifier une dimension actualise les chiffres et la scène. BAT02 — Une valeur vide ou invalide affiche un message près du champ. BAT03 — Une enveloppe utile nulle ou négative bloque la génération d’un aménagement. BAT04 — Le serveur applique les mêmes contrôles que le formulaire.')

page('Étape 1 Placer les poteaux et respecter les distances')
p('But : éviter que les racks traversent les poteaux ou occupent un espace qui doit rester libre. Cette partie utilise les valeurs saisies à l’étape Bâtiment.')
h('Fonctionnement attendu')
bullets(['Afficher les poteaux à leur position réelle dans la scène et dans une vue de dessus.', 'Add X ajoute une travée dans le sens de la longueur ; Add Y ajoute une travée dans le sens de la largeur.', 'Le bouton de retrait associé enlève une travée et réduit la dimension correspondante, sans dépasser le minimum autorisé.', 'Conserver l’espacement demandé lors de ces ajouts et retraits.', 'Réserver autour de chaque poteau une zone interdite aux racks ; réserver également les dégagements des murs.'])
h('Formule de grille observée')
p('Le nombre de travées X est la partie entière inférieure de longueur ÷ espacement demandé. Le nombre de lignes est ce résultat + 1. L’espacement réel est longueur ÷ nombre de travées. Appliquer la même convention à Y après validation du cas non divisible dans cet axe.')
table(['Exemple avec espacement X de 20 ft','Lignes X','Espacement réel'],[
('Longueur 510 ft','26','20,4 ft'),('Longueur 519 ft','26','20,76 ft, affiché 20,8'),('Longueur 520 ft','27','20 ft')],[4,1,2])
h('Exemple de poteaux')
p('Avec 26 lignes X et 21 lignes Y, il y a 546 poteaux. Si les poteaux de bord sont exclus, les poteaux intérieurs sont 24 × 19 = 456. Ces deux compteurs doivent porter des noms différents.')
h('Critères de validation')
p('BAT05 — Add X sur le bâtiment 500 × 400 avec espacement 20 produit une longueur 520 et 567 poteaux. Le retrait restaure le bâtiment initial. BAT06 — Aucun rack ne traverse une zone de poteau interdite. BAT07 — Une vue de dessus permet de comprendre les zones bloquées.')
h('À valider avant développement du placement')
p('Checkpoint doit confirmer les distances métier, les exceptions éventuelles, les voies de sécurité et les règles de repli des baies doubles en simples. Le moteur complet de collision du prototype n’a pas été reproduit ; ce cahier exige un placement vérifiable, sans présumer que sa formule est connue.')

page('Étape 2 Décrire les produits à stocker')
p('But : savoir quelles palettes doivent entrer dans les racks et combien de places elles nécessitent. L’utilisateur peut créer plusieurs lignes de produits, les modifier et les retirer.')
table(['Saisie','Ce que cela signifie','Contrôle attendu'],[
('Nom du produit','Nom lisible, par exemple Produit A.','Obligatoire ; longueur maximale à fixer.'),('Largeur et longueur','Dimensions de la charge sur palette.','Strictement positives ; pouces affichés.'),('Hauteur','Hauteur de charge utilisée pour le calcul des niveaux.','Strictement positive ; convention palette comprise ou non à approuver.'),('Positions demandées','Nombre de places à réserver pour ce produit.','Entier positif ; ne pas confondre avec les cartons par palette.'),('Niveaux souhaités','Nombre de hauteurs de stockage demandé.','Entier au moins égal à 1 ; vérifier le maximum disponible.'),('Mode de baie','Simple, double ou automatique.','Choix obligatoire ; comportement de repli expliqué.')],[1.45,3.25,2.3])
h('Type de palette')
p('Proposer CHEP GMA 40 × 48 in, Euro 31,5 × 47,2 in, Plastic 40 × 48 in, Industrial 48 × 48 in et Custom. Pour Custom, demander les dimensions. Afficher séparément le type de palette et la taille de la charge. Ne pas écraser silencieusement une dimension produit déjà saisie.')
h('Résultats et exemple')
p('Afficher le nombre de produits, la demande totale, les niveaux disponibles et l’affectation par produit. Exemple : A demande 1 200 places et B 800 ; la demande totale est 2 000. L’allocation finale et le déficit éventuel apparaissent après le calcul du stockage.')
h('Cas où la hauteur ne suffit pas')
p('Afficher clairement « 3 niveaux demandés, 2 possibles ». Demander une correction ou expliquer explicitement la réduction appliquée. La formule candidate de niveaux, encore à approuver, se trouve dans l’annexe technique ; elle ne doit pas être présentée comme une règle d’ingénierie certaine.')
h('Critères de validation')
p('PRO01 — Ajouter ou retirer un produit met à jour la demande. PRO02 — Réduire la hauteur du bâtiment recalcule les niveaux possibles et indique les incompatibilités. PRO03 — Les dimensions de palette et de charge restent explicites. PRO04 — Chaque rangée est rattachée au produit qui l’occupe.')

page('Étape 3 Décrire les activités de la journée')
p('But : estimer les mouvements à traiter et les besoins en chariots. Une équipe correspond ici à une période de travail, par exemple Matin ou Après midi.')
h('Saisies')
bullets(['Créer, renommer et retirer une période de travail.', 'Pour chaque période : palettes entrantes par heure, palettes sortantes par heure, heures de travail et opérateurs présents.', 'Pour l’ensemble : jours de travail par semaine et palettes transportées par camion routier.'])
p('Les flux et opérateurs sont des entiers positifs ou nuls. La durée doit être positive ; les jours sont compris entre 1 et 7. Empêcher un total de durées supérieur à 24 heures si les périodes sont successives. Le traitement de périodes simultanées est hors première version, sauf décision de Checkpoint.')
h('Exemple de référence')
table(['Période','Entrées par heure','Sorties par heure','Durée','Opérateurs'],[
('Matin','100','150','8 h','4'),('Après midi','80','120','8 h','4')],[1.4,1.5,1.5,1.15,1.45])
p('Avec 5,5 jours/semaine et 26 palettes/camion : 16 h/jour, 88 h/semaine, 1 440 palettes entrantes et 2 160 sortantes par jour. La pointe observée est 150 palettes/h. Il y a 8 opérateurs cumulés dans la journée, mais au maximum 4 dans une période.')
h('Ne pas confondre les indicateurs')
p('Le compteur du prototype donne 56 camions/jour en calculant uniquement les entrées : 1 440 ÷ 26, arrondi au supérieur. Notre libellé doit donc être Camions entrants estimés. Si les sorties sont ajoutées, afficher un deuxième compteur avec sa propre formule approuvée.')
p('La pointe du prototype est le maximum des débits entrants et sortants de chaque période. Ce choix ne cumule pas les deux flux. Checkpoint doit confirmer si cette convention représente le travail réel attendu des chariots.')
h('Critères de validation')
p('ACT01 — Modifier un débit actualise les volumes et la pointe. ACT02 — Avec 6 h le matin et 8 h l’après midi, les entrées deviennent 1 240/jour. ACT03 — Passer à 6 jours donne 84 h/semaine. ACT04 — Le libellé des camions précise le sens du flux compté.')

page('Étape 4 Comparer les chariots de manutention')
p('But : comparer la place nécessaire à la circulation et le nombre de chariots permettant de traiter le débit. Ces chiffres sont des hypothèses de catalogue à approuver, pas une promesse de performance réelle.')
table(['Type','Allée','Cycle','Débit par heure','Levée maximale','Charge'],[
('Counter Balance','12 ft','120 s','30','240 in','5 000 lb'),('Single Reach','9 ft','144 s','25','360 in','4 500 lb'),('Double Reach','9,5 ft','165 s','22','360 in','4 000 lb'),('VNA','6 ft','180 s','20','540 in','3 500 lb')],[1.45,.8,.8,1.1,1.5,1.35])
h('Informations à afficher')
bullets(['Une fiche du chariot choisi : allée, cycle, levée, charge et exigences de sol.', 'Un comparatif dans le même bâtiment pour les quatre types.', 'Le débit par chariot, la flotte recommandée et son utilisation théorique.', 'Les incompatibilités avec le stockage, la hauteur de levée ou les exigences de sol. Une alerte ne doit pas se limiter à un mot sans explication.'])
h('Calcul à reproduire après approbation')
p('Débit par chariot = 3 600 ÷ durée du cycle, arrondi à l’entier le plus proche. Flotte = pointe ÷ débit par chariot, arrondi au supérieur. Utilisation = pointe ÷ capacité horaire totale de la flotte, affichée en pourcentage.')
p('Exemple : avec Single Reach, 150 palettes/h et 25 par chariot, la recommandation est 6. Avec Double Reach, le prototype utilise 22 après arrondi : 154 palettes/h donnent 7 chariots et 155 en donnent 8. Le cas sans mouvement doit être défini : proposition, 0 chariot et utilisation non applicable.')
h('Critères de validation')
p('MHE01 — Les mêmes entrées d’activité servent à tous les chariots. MHE02 — Les seuils 154 et 155 du Double Reach sont couverts par des tests. MHE03 — La sélection modifie la largeur des allées dans le calcul géométrique. MHE04 — Les restrictions sont expliquées et les combinaisons interdites sont bloquées.')
h('Décisions Checkpoint nécessaires')
p('Confirmer cycles, sol, marges opérationnelles, précision avant arrondi et compatibilités. La charge admissible ne peut pas être validée par produit tant que le poids de sa palette n’est pas saisi ; l’ajout de ce champ doit être décidé avant de revendiquer cette vérification.')

page('Étape 5 Choisir le système de stockage')
p('But : comparer différentes façons de ranger les palettes. Chaque option doit produire une géométrie et des résultats cohérents avec ses règles propres.')
table(['Système','Explication simple','Donnée observée à confirmer'],[
('Single Selective','Accès direct à chaque palette.','Densité ×1 ; sélectivité 100 %.'),('Double Deep','Deux palettes en profondeur.','×1,6 ; 50 % ; équipement compatible requis.'),('Push Back','Les palettes sont poussées sur une file. La dernière entrée ressort d’abord.','×2,2 ; 33 %.'),('Drive In','Stockage dense en profondeur, avec accès du chariot dans les couloirs de stockage.','×2,8 ; 10 %.'),('Pallet Flow','Les palettes avancent sur des rouleaux par gravité. La première entrée ressort d’abord.','×2,5 ; 20 %.'),('2 Way Shuttle','Navette se déplaçant sur un axe principal.','×3 ; 25 %.'),('4 Way Shuttle','Navette capable de changer d’axe de déplacement.','×3,5 ; 40 %.')],[1.35,3.4,2.25])
p('La sélectivité décrit la facilité d’accès direct aux palettes. Les multiplicateurs de densité sont des données affichées du prototype. Ils ne suffisent pas à calculer un plan réel : ne pas multiplier une capacité Selective pour annoncer celle d’un autre système.')
h('Résultats obligatoires')
bullets(['Demande totale, capacité physique, positions allouées et positions manquantes.', 'Rangées occupées et baies par rangée, en distinguant simples et doubles.', 'Niveaux par produit, baies bloquées et conversions en baies courtes.', 'Nombre d’allées réellement utilisé et surface de circulation, avec définition claire.'])
h('Critères de validation')
p('STO01 — La somme des positions par baie égale le total annoncé. STO02 — L’allocation ne dépasse jamais la capacité. STO03 — Une demande impossible affiche un déficit et ses raisons. STO04 — Aucun rack n’occupe les dégagements interdits. STO05 — Le changement de système recalcule la géométrie et les résultats, pas seulement son nom.')
p('Livrer d’abord Single Selective avec des règles validées. Ajouter chaque autre système séparément après approbation de sa profondeur, de ses contraintes et de ses jeux d’essai.')

page('Vue 3D Comprendre le résultat')
p('But : permettre à une personne non spécialiste de comprendre l’aménagement et de retrouver visuellement les résultats chiffrés. La vue occupe la majorité de l’espace disponible dans l’interface.')
h('Ce que la scène doit représenter')
bullets(['Le bâtiment à ses proportions réelles, les poteaux et les espaces laissés libres.', 'Les racks, leurs niveaux et les palettes affectées à chaque produit.', 'Les zones de circulation et les équipements propres au système choisi.', 'Des couleurs lisibles, une légende des produits et des dimensions accompagnées de leur unité.'])
h('Commandes de navigation')
p('Prévoir rotation libre, vue isométrique, dessus, avant, arrière, gauche et droite. Ajouter les vues techniques dessus, côté et façade. Fournir Recentrer, Zoom et Réinitialiser la vue. Les commandes doivent fonctionner avec la souris et disposer de libellés compréhensibles.')
h('Mouvements')
p('Permettre de mettre en pause la rotation et les objets mobiles. Les chariots et navettes doivent suivre des chemins compatibles avec les allées. Une animation illustrative doit être présentée comme telle ; elle ne prouve pas que le débit horaire sera atteint. Une simulation opérationnelle détaillée n’est pas incluse dans cette version.')
h('Cas de contrôle visuel')
p('Afficher un petit bâtiment avec un seul produit pour vérifier les proportions. Ajouter ensuite un poteau au voisinage d’une baie : la baie doit être déplacée, raccourcie selon une règle approuvée, ou supprimée du plan avec une explication. Changer la caméra ne doit pas déformer les dimensions du bâtiment.')
h('Critères de validation')
p('VUE01 — Les chiffres, les racks visibles et les données du rapport proviennent du même calcul. VUE02 — Les trois dimensions restent lisibles. VUE03 — Réinitialiser la caméra affiche l’ensemble du bâtiment. VUE04 — Les objets ne traversent pas les racks ou poteaux. VUE05 — La pause arrête effectivement les mouvements concernés.')
h('Performance et accessibilité')
p('Prévoir un état de chargement et une erreur compréhensible si la 3D ne peut pas démarrer. Les résultats chiffrés restent consultables. Le nombre maximal de baies et le temps de recalcul acceptable doivent être fixés avec un cas de référence matériel avant la recette finale.')

page('Étape 6 Estimer le budget interne')
p('But : obtenir une estimation lisible pour les personnes autorisées. Cette étape est interne. Le rôle administrateur de l’application est proposé comme premier rôle autorisé ; Checkpoint doit approuver ce choix ou demander un droit spécifique.')
h('Champs et règles')
bullets(['Tarif CAD par position, propre à chaque système de stockage.', 'Tarif CAD par chariot, propre à chaque classe.', 'Flotte budgétaire initialisée depuis la recommandation MHE.', 'Tarif optionnel du bâtiment en CAD par sqft ; 0 signifie exclu.', 'Pourcentages d’installation, de transport et de provision.'])
p('Si la flotte budgétaire est modifiée manuellement, afficher l’écart avec la recommandation. Lorsqu’une entrée d’activité change, proposer le réalignement sans supprimer silencieusement une dérogation. Les tarifs réels doivent être fournis par Checkpoint, avec leur date d’effet.')
h('Exemple de calcul appréhendable')
table(['Poste','Calcul de référence','Montant CAD'],[
('Stockage','2 000 positions × 120','240 000'),('Chariots','6 × 62 500','375 000'),('Bâtiment','Tarif 0 donc exclu','0'),('Sous total','Somme des trois postes','615 000'),('Installation','12 % du sous total','73 800'),('Transport','5 % du sous total','30 750'),('Provision','8 % du sous total','49 200'),('Total','Sous total et trois majorations','768 750')],[1.6,3.75,1.65])
p('Chaque pourcentage s’applique au même sous-total, y compris le bâtiment lorsqu’il est inclus. Les pourcentages ne sont pas appliqués les uns après les autres. Les taxes et conditions de devis doivent être approuvées séparément.')
h('Critères de validation')
p('BUD01 — L’exemple donne 768 750 CAD. BUD02 — Ajouter un tarif bâtiment le fait entrer dans le sous-total et dans l’assiette des majorations. BUD03 — Un utilisateur non autorisé ne peut obtenir les coûts ni par l’écran, ni par l’API, ni par un export. BUD04 — Une dérogation de flotte reste visible.')

page('Étape 7 Relire et exporter le rapport')
p('But : présenter une configuration compréhensible et partageable. Le rapport reprend le nom du workspace ; il ne demande pas de remplir une nouvelle inscription.')
h('Contenu commun')
bullets(['Bâtiment, grille de poteaux et dégagements.', 'Produits, dimensions, demande, niveaux et modes de baie.', 'Périodes de travail, flux, volumes et hypothèses de pointe.', 'Chariot retenu, largeur d’allée et flotte recommandée.', 'Système de stockage, capacité, allocation, déficit et contraintes.', 'Date, unités, version des règles de calcul et avertissements restant à résoudre.'])
h('Deux sorties différentes')
p('Rapport client : données techniques et hypothèses utiles à la compréhension, sans tarifs ni coûts internes. Rapport interne : mêmes informations avec les tarifs, la flotte budgétaire et les montants détaillés. Chaque sortie doit être construite avec une liste explicite de champs autorisés.')
p('Première livraison : récapitulatif lisible à l’écran et téléchargement JSON. Un PDF mis en page pourra être livré ensuite si Checkpoint le demande. Le prototype fournit du JSON dans les essais réalisés ; ne pas annoncer un PDF déjà disponible.')
h('Défaut du prototype à éviter')
p('Le budget masqué à l’écran reste présent dans son export client, à l’intérieur des résultats de calcul. Notre export doit exclure ces champs à tous les niveaux. Cacher un bouton ou retirer seulement le bloc Budget ne suffit pas.')
h('Critères de validation')
p('RAP01 — Les valeurs du rapport correspondent exactement à la configuration enregistrée. RAP02 — Le JSON client ne contient aucun coût, tarif ou total financier. RAP03 — Le téléchargement interne est réservé au rôle autorisé. RAP04 — Un déficit ou une incompatibilité reste visible dans le rapport. RAP05 — Les fichiers indiquent les unités et la version du moteur.')
h('Présentation des avertissements')
p('Écrire par exemple « 120 places manquent pour le produit B » ou « Le chariot choisi ne peut pas atteindre le niveau demandé ». Éviter un simple FITS ou TIGHT sans définition. Ne jamais annoncer une implantation approuvée si des règles ou des contraintes restent non validées.')

page('Organisation du développement et sauvegarde')
p('Cette page s’adresse au développeur. Elle transforme le parcours utilisateur en lots livrables sans imposer une réécriture des fonctionnalités déjà présentes.')
table(['Lot','Travail à réaliser','Condition pour passer au suivant'],[
('1','Configuration versionnée et sauvegarde par workspace.','Rechargement et changement de workspace fiables.'),('2','Bâtiment, grille, poteaux et dégagements.','Tests BAT01 à BAT07 validés.'),('3','Produits et placement Single Selective.','Comptage cohérent et déficit explicite.'),('4','Activité et chariots de manutention.','Formules et compatibilités approuvées.'),('5','Autres systèmes de stockage un par un.','Chaque système a ses règles et ses cas de recette.'),('6','Vue 3D complète et mouvements.','Scène cohérente avec le calcul.'),('7','Budget autorisé et rapports filtrés.','Tests d’accès et d’export validés.')],[.45,3.65,2.9])
h('Persistance et droits')
p('Sauvegarder les entrées dans le workspace sélectionné. Une réouverture restaure les paramètres. Un changement de workspace n’écrase pas celui que l’utilisateur quitte. Conserver les règles owner et utilisateurs partagés existantes ; une lecture ou écriture non autorisée est refusée côté serveur. Afficher l’état de sauvegarde uniquement si nécessaire, notamment en cas d’erreur.')
h('Séparation technique attendue')
p('Frontend : une page par étape dans le layout existant, avec composants de champs réutilisés. Backend Python : router reçoit la requête, handler coordonne, service applique les règles et accède aux modèles SQLModel. Le moteur de calcul reste séparé des accès à la base pour pouvoir être testé indépendamment.')
p('La scène, les indicateurs et le rapport consomment le même résultat calculé. Les dépendances FastAPI contrôlent la session et le rôle ; les opérations sur un workspace utilisent les contrôles de propriétaire ou de membre déjà prévus. Ajouter une permission interne au budget après approbation du modèle de rôles.')
h('Contrôles indispensables')
p('Valider les champs et leurs combinaisons côté serveur. Versionner le schéma et les règles. Protéger les mises à jour concurrentes pour éviter qu’un utilisateur écrase silencieusement les changements d’un autre. Prévoir une erreur de calcul lisible et conserver la dernière configuration valide.')

page('Annexe Calculs et décisions à faire approuver')
h('Calculs de référence vérifiés sur les essais')
table(['Indicateur','Règle de référence'],[
('Surface et volume','Longueur × largeur ; puis surface × hauteur.'),('Entrées et sorties par jour','Somme du débit de chaque période × sa durée, séparément par sens.'),('Heures par semaine','Somme des heures de période × jours par semaine.'),('Pointe observée','Maximum de tous les débits entrants et sortants.'),('Camions entrants','Entrées journalières ÷ palettes par camion, arrondi au supérieur.'),('Débit et flotte MHE','Débit = 3 600 ÷ cycle arrondi ; flotte = pointe ÷ débit arrondi au supérieur.'),('Capacité de baie','Palettes par poutre × niveaux effectifs × profondeur réelle en palettes.')],[1.7,5.3])
h('Formule candidate des niveaux')
p('Prendre la hauteur du bâtiment en pouces, retirer 24 pouces, puis diviser par la hauteur du produit augmentée de 12 pouces. Garder la partie entière inférieure. Cette formule correspond aux seuils observés ; les marges de 24 et 12 pouces sont inférées et doivent être approuvées.')
p('Exemple : bâtiment 22 ft, produit 60 in : (264 − 24) ÷ (60 + 12) donne 3 niveaux après arrondi inférieur. Le traitement des cas trop bas et le minimum admis restent à définir. Aucun résultat invalide ne doit être masqué par un niveau forcé sans explication.')
h('Questions précises pour Checkpoint')
bullets(['Quelles dimensions, distances aux murs et marges autour des poteaux faut-il imposer pour chaque solution ?', 'La hauteur produit inclut-elle la palette ? Quelles réserves verticales appliquer ?', 'Comment placer les baies et attribuer les rangées entre produits ? Quelles règles de repli sont autorisées ?', 'Quelles profondeurs, contraintes FIFO ou LIFO et compatibilités MHE faut-il appliquer aux sept stockages ?', 'La pointe doit-elle prendre le maximum des flux ou additionner certains mouvements ? Quelle marge de productivité prévoir ?', 'Quels tarifs CAD, taxes, dates d’effet et rôles autorisés au budget faut-il utiliser ?'])
p('Le cahier des charges est prêt à être utilisé comme plan de réalisation. Les points ci-dessus doivent être tranchés avant de qualifier les résultats de validés pour un projet client. Les sources techniques détaillées sont conservées dans reference.html, formulas.html et les fichiers JSON du même dossier.')

output = ROOT / 'CPG_Studio_Cahier_des_charges_configurateur.docx'
doc.save(output)

# Keep the two requested readable formats aligned with the same content.
md = []
body = []
sections = []
heading_index = 0
for element in doc.element.body:
    if element.tag == qn('w:p'):
        par = Paragraph(element, doc)
        text = par.text.strip()
        if not text:
            continue
        escaped = html.escape(text)
        if par.style.name == 'Title':
            md.append('# ' + text)
            body.append('<h1>' + escaped + '</h1>')
        elif par.style.name == 'Heading 1':
            heading_index += 1
            ident = 'part-' + str(heading_index)
            sections.append((ident, text))
            md.append('## ' + text)
            body.append(f'<h2 id="{ident}">{escaped}</h2>')
        elif par.style.name.startswith('Heading'):
            md.append('### ' + text)
            body.append('<h3>' + escaped + '</h3>')
        elif par.style.name == 'List Bullet':
            md.append('- ' + text)
            body.append('<ul><li>' + escaped + '</li></ul>')
        else:
            md.append(text)
            body.append('<p>' + escaped + '</p>')
    elif element.tag == qn('w:tbl'):
        t = Table(element, doc)
        rows = [[c.text.replace('\n', ' ') for c in r.cells] for r in t.rows]
        md.append('| ' + ' | '.join(v.replace('|','\\|') for v in rows[0]) + ' |')
        md.append('| ' + ' | '.join('---' for _ in rows[0]) + ' |')
        md.extend('| ' + ' | '.join(v.replace('|','\\|') for v in r) + ' |' for r in rows[1:])
        body.append('<div class="table"><table><thead><tr>' + ''.join('<th scope="col">'+html.escape(v)+'</th>' for v in rows[0]) + '</tr></thead><tbody>')
        for row in rows[1:]:
            body.append('<tr>' + ''.join('<td>'+html.escape(v)+'</td>' for v in row) + '</tr>')
        body.append('</tbody></table></div>')

# Adjacent list items remain one list in both formats.
markdown = '\n\n'.join(md)
import re
markdown = re.sub(r'(?m)^(- .+)\n\n(?=- )', r'\1\n', markdown)
markdown = re.sub(r'(?m)^(\|.+\|)\n\n(?=\|)', r'\1\n', markdown)
markdown += '\n\nSources : [référence fonctionnelle](reference.html), [vérification des formules](formulas.html), [scénarios observés](scenarios.json).\n'
(ROOT / 'cahier-des-charges.md').write_text(markdown, encoding='utf-8', newline='\n')
toc = '<nav aria-label="Sommaire"><strong>Sommaire</strong><ol>' + ''.join(f'<li><a href="#{ident}">{html.escape(text)}</a></li>' for ident,text in sections) + '</ol></nav>'
content = '\n'.join(body).replace('</li></ul>\n<ul><li>', '</li><li>')
first_end = content.index('</h1>') + len('</h1>')
content = content[:first_end] + '<p class="download"><a href="cahier-des-charges.md">Version Markdown</a></p>' + toc + content[first_end:]
css = '''*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#eef2f4;color:#183440;font:16px/1.65 "Segoe UI",Arial,sans-serif}main{max-width:1080px;margin:32px auto;background:white;padding:48px 56px}h1,h2,h3{color:#003144;line-height:1.3}h1{font-size:34px}h2{font-size:26px;margin-top:56px;padding-top:20px;border-top:2px solid #2eb9b1;scroll-margin-top:24px}h3{font-size:19px;margin-top:28px}nav{background:#f3f7f8;padding:20px 28px;margin:24px 0}nav li{margin:5px 0}a{color:#087579}p,li{max-width:95ch}li{margin-bottom:8px}.table{overflow-x:auto;margin:20px 0}table{width:100%;border-collapse:collapse;font-size:14px}th,td{border:1px solid #d4dfe3;padding:12px 14px;text-align:left;vertical-align:top}th{background:#003144;color:white}tbody tr:nth-child(even){background:#f4f7f8}footer{border-top:1px solid #d4dfe3;margin-top:40px;padding-top:18px;font-size:14px}.download{font-size:14px}@media(max-width:720px){main{margin:0;padding:24px 18px}h1{font-size:27px}h2{font-size:23px}th,td{padding:9px;font-size:13px}}@media print{body{background:white;font-size:11pt}main{margin:0;padding:0;max-width:none}nav,.download{display:none}h2{break-before:page;border:none;padding:0;margin:0 0 20px}h3{break-after:avoid}tr{break-inside:avoid}thead{display:table-header-group}a{color:inherit}table{font-size:10pt}@page{size:A4;margin:18mm}}'''
page_html = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cahier des charges du configurateur entrepôt CPG Studio</title><style>' + css + '</style></head><body><main>' + content + '<footer>Sources : <a href="reference.html">référence fonctionnelle</a> · <a href="formulas.html">vérification des formules</a> · <a href="scenarios.json">scénarios observés</a></footer></main></body></html>'
(ROOT / 'cahier-des-charges.html').write_text(page_html, encoding='utf-8', newline='\n')
print('Created cahier-des-charges.html and cahier-des-charges.md')
