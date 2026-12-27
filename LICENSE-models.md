# Model and text licences

The files in `public/models/` (body layers, vessel centre-lines, heart mesh and heart data, descriptions) are adapted from:

- **Z-Anatomy** by Gauthier Kervyn — Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0).
  https://github.com/LluisV/Z-Anatomy
- **BodyParts3D**, © The Database Center for Life Science (DBCLS) — Creative Commons Attribution 4.0 (CC BY 4.0).
  https://lifesciencedb.jp/bp3d/
- Part descriptions: **Wikipedia contributors**, CC BY-SA 4.0, as bundled in Z-Anatomy.

Changes made by CARDIOVERSE: meshes decimated and quantised for the web, vessel curves resampled and oriented by blood-flow
direction, heart walls tagged (inside/outside, fat, coronary territory), ambient occlusion baked, and valve, flow-path,
conduction and camera landmarks measured on the heart (`tools/`).

These adapted files are shared under **CC BY-SA 4.0**: https://creativecommons.org/licenses/by-sa/4.0/
The application source code keeps the repository's own licence.

`public/models/opening_heart.bin` (the heart of the opening) and `public/landing/opening-heart.webp` (a picture of it) are simplified from the same heart model (Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0, built on BodyParts3D by DBCLS, CC BY 4.0) and are shared under CC BY-SA 4.0.
