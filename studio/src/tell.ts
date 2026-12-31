// Said to people who listen to the page, about what otherwise only shows. The same words twice are heard twice.
export const tell = (words: string) => { const said = document.querySelector(".told"); if (said) said.textContent = said.textContent === words ? `${words}\u00a0` : words; };
