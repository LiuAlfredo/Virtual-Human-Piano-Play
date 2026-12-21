// World-space reflections for the eight hall lighting designs.
const themes={
  original:[.05,.007,.12,.034],
  sakura:[.026,.013,.21,.046],
  ocean:[.095,.032,.64,.076],
  flame:[.038,.012,.2,.074],
  ice:[.12,.006,.04,.049],
  moon:[.028,.003,.17,.055],
  storm:[.016,.009,.51,.061],
  autumn:[.063,.018,.09,.078]
}

export function hallLightPattern(theme){
  return themes[theme??'original']
}
