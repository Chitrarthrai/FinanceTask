/** An id made on the phone, kept while a form is open: trying a failed save again can't make a second copy. */
export const newId = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
